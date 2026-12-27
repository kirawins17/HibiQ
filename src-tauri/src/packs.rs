//! Style packages: styles that are not in the exe until they are asked for (tools/packs.mjs takes them
//! out of the build, docs/packages.md). The list of every style's files, with their SHA-256, is in
//! the exe, so whatever the server or the disk hands over is checked against it: a file that does not
//! match is never served to the page. Files lie in <data>/packs under their own hash.
use serde::Deserialize;
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use std::borrow::Cow;
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::fs;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;
use tauri::utils::assets::{AssetKey, AssetsIter, CspHash};
use tauri::{App, Assets, Runtime};

#[derive(Deserialize)]
struct Index {
    base: String,
    packs: BTreeMap<String, Vec<(String, String, u64)>>,
}

struct Shelf {
    dir: PathBuf,
    base: String,
    packs: BTreeMap<String, Vec<(String, String, u64)>>,
    /// path in the app -> its hash
    files: HashMap<String, String>,
    /// what the listener has asked to have; kept over updates, when the files themselves change
    want: Mutex<BTreeSet<String>>,
    busy: tokio::sync::Mutex<()>,
}

static SHELF: OnceLock<Shelf> = OnceLock::new();

fn hash(b: &[u8]) -> String {
    Sha256::digest(b).iter().map(|x| format!("{x:02x}")).collect()
}

impl Shelf {
    fn new(index: &[u8], dir: PathBuf, base: Option<String>) -> Option<Self> {
        let i: Index = serde_json::from_slice(index).ok()?;
        let sound = |sha: &str| sha.len() == 64 && sha.bytes().all(|b| b.is_ascii_hexdigit());
        if !i.packs.values().flatten().all(|(_, sha, _)| sound(sha)) {
            return None;
        }
        let files: HashMap<_, _> = i.packs.values().flatten().map(|(p, sha, _)| (p.clone(), sha.clone())).collect();
        let _ = fs::create_dir_all(&dir);
        // what an older version of HibiQ needed and this one does not
        let known: HashSet<&String> = files.values().collect();
        for f in fs::read_dir(&dir).into_iter().flatten().flatten() {
            let name = f.file_name().to_string_lossy().into_owned();
            if name != "wanted.json" && !known.contains(&name) {
                let _ = fs::remove_file(f.path());
            }
        }
        let mut want: BTreeSet<String> = fs::read(dir.join("wanted.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        // Vespera was called Hushfall until 3.19
        if want.remove("hushfall") {
            want.insert("vespera".into());
        }
        let s = Self { dir, base: base.unwrap_or(i.base), packs: i.packs, files, want: Mutex::new(want), busy: tokio::sync::Mutex::new(()) };
        s.adopt();
        Some(s)
    }

    /// A style whose files are all here belongs to the listener, whatever the list says: the list may be
    /// lost or cut short, or the files were put in the folder while HibiQ was closed. One that is only
    /// here through files it shares with others was never asked for, so it stays a download.
    fn adopt(&self) {
        let mut users: HashMap<&String, HashSet<&String>> = HashMap::new();
        for (id, files) in &self.packs {
            for (_, sha, _) in files {
                users.entry(sha).or_default().insert(id);
            }
        }
        let known = self.want.lock().unwrap().clone();
        let found: Vec<String> = self
            .packs
            .iter()
            .filter(|(id, files)| {
                !known.contains(*id)
                    && files.iter().any(|(_, sha, _)| users[sha].len() == 1)
                    && self.missing(id).is_empty()
                    && files.iter().all(|(path, ..)| self.read(path).is_some())
            })
            .map(|(id, _)| id.clone())
            .collect();
        if !found.is_empty() {
            crate::log::log("info", &format!("style packages found on this PC: {}", found.join(", ")));
            self.want.lock().unwrap().extend(found);
            self.keep_want();
        }
    }

    fn missing(&self, id: &str) -> Vec<&(String, String, u64)> {
        self.packs.get(id).into_iter().flatten().filter(|(_, sha, size)| fs::metadata(self.dir.join(sha)).map_or(true, |m| m.len() != *size)).collect()
    }

    fn state(&self) -> Value {
        let want = self.want.lock().unwrap().clone();
        let mut out = Map::new();
        for (id, files) in &self.packs {
            let w = want.contains(id);
            let left: u64 = self.missing(id).iter().map(|(_, _, n)| n).sum();
            let size: u64 = files.iter().map(|(_, _, n)| n).sum();
            out.insert(id.clone(), json!({ "size": size, "left": left, "want": w, "have": w && left == 0 }));
        }
        Value::Object(out)
    }

    fn keep_want(&self) {
        let w = self.want.lock().unwrap().clone();
        // written beside it first: a PC that goes off halfway leaves the old list, not half of the new one
        let part = self.dir.join("wanted.json.part");
        let _ = fs::write(&part, serde_json::to_vec(&w).unwrap_or_default()).and_then(|_| fs::rename(&part, self.dir.join("wanted.json")));
    }

    fn read(&self, path: &str) -> Option<Vec<u8>> {
        let sha = self.files.get(path.trim_start_matches('/'))?;
        let at = self.dir.join(sha);
        let b = fs::read(&at).ok()?;
        if hash(&b) == *sha {
            return Some(b);
        }
        crate::log::log("warn", &format!("style package file damaged: {path}"));
        let _ = fs::remove_file(at); // asked for again next time
        None
    }

    async fn fetch(&self, sha: &str, size: u64, mut on: impl FnMut(u64)) -> Result<(), String> {
        const OFFLINE: &str = "the download did not get through";
        let mut b: Vec<u8> = Vec::with_capacity(size as usize);
        if self.base.starts_with("https://") {
            static C: OnceLock<reqwest::Client> = OnceLock::new();
            // a slow line may take minutes; one that says nothing for 20 s is gone
            let c = C.get_or_init(|| reqwest::Client::builder().connect_timeout(Duration::from_secs(15)).read_timeout(Duration::from_secs(20)).build().expect("http client"));
            let mut r = c.get(format!("{}/{sha}", self.base)).send().await.and_then(|r| r.error_for_status()).map_err(|_| OFFLINE)?;
            while let Some(part) = r.chunk().await.map_err(|_| OFFLINE)? {
                b.extend_from_slice(&part);
                if b.len() as u64 > size {
                    break;
                }
                on(b.len() as u64);
            }
        } else {
            b = fs::read(PathBuf::from(&self.base).join(sha)).map_err(|_| OFFLINE)?;
        }
        if hash(&b) != sha {
            return Err("the download arrived damaged".into());
        }
        let part = self.dir.join(format!("{sha}.part"));
        fs::write(&part, &b).and_then(|_| fs::rename(&part, self.dir.join(sha))).map_err(|_| "it could not be saved on this PC".to_string())
    }

    async fn get(&self, id: &str, mut on: impl FnMut(u64)) -> Result<(), String> {
        if !self.packs.contains_key(id) {
            return Err("there is no such package".into());
        }
        let _one = self.busy.lock().await;
        self.want.lock().unwrap().insert(id.into());
        let mut done = 0;
        let mut seen = HashSet::new();
        for (_, sha, size) in self.missing(id) {
            if seen.insert(sha) {
                if let Err(e) = self.fetch(sha, *size, |n| on(done + n)).await {
                    return Err(e);
                }
            }
            done += size;
            on(done);
        }
        self.keep_want();
        Ok(())
    }

    async fn drop(&self, id: &str) {
        let _one = self.busy.lock().await;
        self.want.lock().unwrap().remove(id);
        self.keep_want();
        let want = self.want.lock().unwrap().clone();
        let used: HashSet<&String> = want.iter().filter_map(|w| self.packs.get(w)).flatten().map(|(_, sha, _)| sha).collect();
        for (_, sha, _) in self.packs.get(id).into_iter().flatten().filter(|(_, sha, _)| !used.contains(sha)) {
            let _ = fs::remove_file(self.dir.join(sha));
        }
    }
}

/// `index` is the build's packs.json; a build without one carries every style itself
pub fn open(index: Option<Vec<u8>>, dir: PathBuf, base: Option<String>) {
    if let Some(s) = index.and_then(|i| Shelf::new(&i, dir, base)) {
        let _ = SHELF.set(s);
    }
}
/// every package: its size, what is left to fetch, whether it is wanted and whether it is all here
pub fn state() -> Value {
    SHELF.get().map_or(Value::Null, Shelf::state)
}
pub async fn get(id: &str, on: impl FnMut(u64)) -> Result<(), String> {
    SHELF.get().ok_or("this build has every style already")?.get(id, on).await
}
pub async fn drop(id: &str) {
    if let Some(s) = SHELF.get() {
        s.drop(id).await;
    }
}

/// the exe's own files first, then the packages'
pub struct Files<R: Runtime>(pub Box<dyn Assets<R>>);
impl<R: Runtime> Assets<R> for Files<R> {
    fn setup(&self, app: &App<R>) {
        self.0.setup(app)
    }
    fn get(&self, key: &AssetKey) -> Option<Cow<'_, [u8]>> {
        self.0.get(key).or_else(|| SHELF.get()?.read(key.as_ref()).map(Cow::Owned))
    }
    fn iter(&self) -> Box<AssetsIter<'_>> {
        self.0.iter()
    }
    fn csp_hashes(&self, html: &AssetKey) -> Box<dyn Iterator<Item = CspHash<'_>> + '_> {
        self.0.csp_hashes(html)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn shelf(name: &str, twist: bool) -> Shelf {
        let root = std::env::temp_dir().join(format!("hibiq-packs-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let from = root.join("from");
        fs::create_dir_all(&from).unwrap();
        let (a, b) = (hash(b"aaaa"), hash(b"bb"));
        fs::write(from.join(&a), if twist { b"xxxx" } else { b"aaaa" }).unwrap();
        fs::write(from.join(&b), b"bb").unwrap();
        open_at(&root)
    }

    /// the shelf as HibiQ finds it when it starts
    fn open_at(root: &std::path::Path) -> Shelf {
        let (a, b) = (hash(b"aaaa"), hash(b"bb"));
        let index = json!({ "base": root.join("from"), "packs": { "one": [["x/a.js", a, 4], ["x/b.js", b, 2]], "two": [["x/b.js", b, 2]] } }).to_string();
        Shelf::new(index.as_bytes(), root.join("to"), None).unwrap()
    }

    #[test]
    fn files_on_the_disk_count_whatever_the_list_says() {
        let s = shelf("adopt", false);
        let (dir, root) = (s.dir.clone(), s.dir.parent().unwrap().to_path_buf());
        let put = |b: &[u8]| fs::write(dir.join(hash(b)), b).unwrap();
        put(b"aaaa");
        assert_eq!(open_at(&root).state()["one"]["have"], false); // half of it is still to come
        put(b"bb");
        let s = open_at(&root); // no list at all
        assert_eq!(s.state()["one"]["have"], true);
        assert_eq!(s.state()["two"]["have"], false); // only here because "one" uses the same file
        fs::write(dir.join("wanted.json"), b"[\"on").unwrap(); // a list cut short
        let s = open_at(&root);
        assert_eq!(s.state()["one"]["have"], true);
        assert_eq!(fs::read(dir.join("wanted.json")).unwrap(), b"[\"one\"]");
        // taken off by the listener: it does not come back
        tauri::async_runtime::block_on(s.drop("one"));
        assert_eq!(open_at(&root).state()["one"]["have"], false);
        // the right names and sizes with the wrong bytes are not a style
        put(b"bb");
        fs::write(dir.join(hash(b"aaaa")), b"xxxx").unwrap();
        assert_eq!(open_at(&root).state()["one"]["have"], false);
    }

    #[test]
    fn gets_shares_and_drops() {
        let s = shelf("share", false);
        tauri::async_runtime::block_on(async {
            assert!(s.read("/x/a.js").is_none());
            let mut seen = 0;
            s.get("one", |n| seen = n).await.unwrap();
            assert_eq!(seen, 6);
            assert_eq!(s.read("/x/a.js").unwrap(), b"aaaa");
            assert_eq!(s.state()["two"]["have"], false); // its one file is here, but nobody asked for it
            s.get("two", |_| {}).await.unwrap();
            s.drop("one").await;
            assert!(s.read("/x/a.js").is_none());
            assert_eq!(s.read("/x/b.js").unwrap(), b"bb"); // the other style still needs it
            assert!(s.read("/../wanted.json").is_none());
        });
    }

    #[test]
    fn refuses_what_does_not_match() {
        let s = shelf("twist", true);
        tauri::async_runtime::block_on(async {
            assert!(s.get("one", |_| {}).await.is_err());
            assert!(s.read("/x/a.js").is_none());
            assert_eq!(s.state()["one"]["have"], false);
            // and a file changed on the disk afterwards is not served either
            s.get("two", |_| {}).await.unwrap();
            fs::write(s.dir.join(hash(b"bb")), b"zz").unwrap();
            assert!(s.read("/x/b.js").is_none());
        });
    }
}
