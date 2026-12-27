#!/usr/bin/env python3
"""On a Mac runner: does HibiQ start, draw its demo lyrics, and follow a song played in Apple's Music app?

    python3 tools/mac-follow.py <HibiQ.app> <folder for the results>

The song, its names and its words are made here. HibiQ reads Music by itself (no HIBIQ_BRIDGE_APP) and is asked through
watch.jsonl (src-tauri/src/os/macos/watch.rs). If Music is not followed this fails; the demo is a check and a picture of
its own and never stands in for it. It adds a song to Music and presses Allow, so it only runs where CI=true.
"""
import array, glob, json, math, os, re, shutil, subprocess, sys, tempfile, time, wave

TITLE, ARTIST, ALBUM, LENGTH, STEP = "Quibbory Lanternook", "Nobbin Tweezle", "Runner Test", 180, 6
LINES = [f"Lantern {n + 1} drifts over the yard" for n in range(LENGTH // STEP)]
WORDS = "\n".join(f"[{n * STEP // 60:02d}:{n * STEP % 60:02d}.00]{line}" for n, line in enumerate(LINES))
VIDEO = "eMv6SCniTPg"  # a street film the Drive style shows too: no words of anybody's in the pictures
NEAR = 1000  # ms HibiQ may be away from what Music says, on a slow runner

results = []
now = lambda: time.time() * 1000
flat = lambda s: re.sub(r"[^a-z0-9]", "", (s or "").lower())


def check(ok, what):
    results.append((bool(ok), what))
    print("PASS" if ok else "FAIL", what, flush=True)
    with open(os.path.join(OUT, "results.txt"), "a") as f:  # at once: a run cut short still tells what it found
        f.write(f"{'PASS' if ok else 'FAIL'} {what}\n")
    return bool(ok)


def untested(what):
    print("NOT TESTED", what, flush=True)
    with open(os.path.join(OUT, "results.txt"), "a") as f:
        f.write(f"NOT TESTED {what}\n")


def note(what):
    print("    ", what, flush=True)
    with open(os.path.join(OUT, "macos-said.txt"), "a") as f:
        f.write(what + "\n")


def run(args, secs=20):
    """never waits longer than `secs`: a permission question would hold it for good"""
    try:
        r = subprocess.run(args, capture_output=True, text=True, timeout=secs, stdin=subprocess.DEVNULL)
        return r.returncode, (r.stdout.strip() or r.stderr.strip())
    except subprocess.TimeoutExpired:
        return None, f"no answer within {secs} s"


def picture(name):
    run(["screencapture", "-x", "-t", "jpg", os.path.join(OUT, name + ".jpg")])


# Windows stand in the way on a new Mac: Music's own two welcome sheets, and macOS asking "X wants access to control Music".
# The screen is read as a person reads it (tools/mac-screen.swift) and the button is clicked where its word stands. Every one
# is written down with a picture first; a question that is not about Music or from HibiQ itself is left alone.
SHEETS = (["Start", "Listening"], ["Not", "Now"])
# where they stood on the runner's 1024 x 768 screen on 27 December, for when the reading finds nothing
PLACES = {"Start Listening": (512, 543), "Not Now": (325, 671), "Allow": (571, 344)}
CLICK = """
ObjC.import('CoreGraphics')
function run(a) {
  const p = $.CGPointMake(+a[0], +a[1])
  for (const k of [5, 1, 2]) { $.CGEventPost(0, $.CGEventCreateMouseEvent(null, k, p, 0)); delay(0.15) }
  return 'clicked at ' + a
}"""
asked = []


def words_on_screen():
    shot = os.path.join(TMP, "screen.png")
    run(["screencapture", "-x", shot])
    code, said = run([SCREEN, "read", shot], 40)
    return [json.loads(x)["words"] for x in said.split("\n") if x] if code == 0 else []


def button_to_press(lines):
    """(why, x, y) of the button that has to be pressed now, or None. `lines`: words with their places, as mac-screen reads them"""
    plain = lambda w: w["w"].replace("\u2019", "'").strip("\"\u201c\u201d.,")
    text = " ".join(plain(w) for line in lines for w in line)
    allow = [w for line in lines for i, w in enumerate(line) if plain(w) in ("Allow", "OK") and not (i and plain(line[i - 1]).startswith("Don"))]
    # a question has both answers on the screen; the word "Allow" alone may be anywhere
    if allow and "Don't" in text and ("HibiQ" in text or ("access to control" in text and "Music" in text)):
        w = max(allow, key=lambda w: (w["y"], w["x"]))
        return "question", w["x"], w["y"]
    for line in lines:
        got = [plain(w) for w in line]
        for sheet in SHEETS:
            for i in range(len(got) - 1):
                # alone, or beside another button read as one line with it
                if got[i:i + 2] == sheet and len(got) <= 3:
                    return "welcome", (line[i]["x"] + line[i + 1]["x"]) / 2, line[i]["y"]
    return None


def answer():
    """looks once at the screen and presses what is in the way; what it pressed, or None"""
    lines = words_on_screen()
    b = button_to_press(lines)
    if not b:
        return None
    if len(asked) < 12:
        asked.append(b[0])
        picture(f"question-{len(asked)}")
        note(f"on the screen ({b[0]}): " + " ".join(w["w"] for line in lines for w in line)[:900])
    note(f"the test pressed it: {run([SCREEN, 'click', f'{b[1]:.4f}', f'{b[2]:.4f}'], 10)[1]}")
    return b[0]


def press(name):
    """the button that has to be there now: read, or else pressed where it stood before"""
    if not answer():
        x, y = PLACES[name]
        note(f"{name} was not read, pressed at its known place: {run(['osascript', '-l', 'JavaScript', '-e', CLICK, str(x), str(y)], 10)[1]}")
    time.sleep(5)


def music(script, secs=20):
    return run(["osascript", "-e", f'tell application "Music"\n{script}\nend tell'], secs)


def first_word_with_music():
    # something only Music itself can answer: its version may be read without asking it, and then no question comes
    p = subprocess.Popen(["osascript", "-e", 'tell application "Music" to get player state'], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, stdin=subprocess.DEVNULL)
    until = time.time() + 90
    time.sleep(6)
    while p.poll() is None and time.time() < until:
        press("Allow")
    if p.poll() is None:
        p.kill()
        return False, "no answer within 90 s"
    return p.returncode == 0, p.stdout.read().strip()


def songs():
    said = music("count of tracks of library playlist 1")[1]
    return int(said) if said.isdigit() else 0


def add_song(path):
    """with a sheet still open Music says nothing and takes nothing, so its library is counted"""
    for n in range(3):
        note(f"add: {run(['osascript', '-e', f'set f to POSIX file {json.dumps(path)}', '-e', 'tell application "Music" to add f'], 60)[1] or 'no words'}")
        for _ in range(4):
            time.sleep(1.5)
            if songs():
                return True
        picture(f"not-added-{n + 1}")
        press("Not Now")
    return False


def make_song(path):
    """a quiet tune of our own: four chords, one soft note every half second"""
    rate, notes = 22050, [220, 277.2, 329.6, 440, 196, 246.9, 293.7, 392, 174.6, 220, 261.6, 349.2, 164.8, 207.7, 246.9, 329.6]
    beat, tune = rate // 2, array.array("h")
    bars = [array.array("h", (int(6000 * math.exp(-3 * i / beat) * math.sin(2 * math.pi * f * i / rate)) for i in range(beat))) for f in notes]
    for n in range(LENGTH * 2):
        tune.extend(bars[n % len(bars)])
    with wave.open(path + ".wav", "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(rate)
        w.writeframes(tune.tobytes())
    return run(["afconvert", "-f", "m4af", "-d", "aac", "-b", "64000", path + ".wav", path + ".m4a"], 60)


class Hibiq:
    """HibiQ, opened as a person opens it, so that macOS asks about HibiQ and not about this script"""

    def __init__(self, name, song, **env):
        self.name, self.data = name, tempfile.mkdtemp(prefix="hibiq-")
        self.told = os.path.join(self.data, "song.json")
        with open(self.told, "w") as f:
            json.dump(song, f)
        env = {"HIBIQ_DATA_DIR": self.data, "HIBIQ_TEST_WATCH": self.told, "HIBIQ_TEST_HOTKEY_MODS": "none", **env}
        self.out = os.path.join(OUT, name + "-out.txt")
        open(self.out, "w").close()
        code, said = run(["open", "-n", "-F", *[x for k, v in env.items() for x in ("--env", f"{k}={v}")], "--stdout", self.out, "--stderr", self.out, APP], 60)
        if code != 0:
            note(f"open: {said}")

    def pid(self):
        return next(iter(run(["pgrep", "-f", APP + "/Contents/MacOS/"])[1].split()), None)

    def rows(self):
        try:
            with open(os.path.join(self.data, "watch.jsonl")) as f:
                lines = f.read().split("\n")[:-1]  # the last one may be half written
        except OSError:
            return []
        rows = [json.loads(x) for x in lines[-20:]]
        return [r for r in rows if isinstance(r["page"], dict)]

    def wait(self, good, secs, asks=False):
        """the first new row that is as it should be, or None"""
        start, until, looked = now(), time.time() + secs, 0
        while time.time() < until:
            for r in self.rows():
                if r["t"] >= start and good(r):
                    return r
            if asks and time.time() - looked > 4:
                answer()
                looked = time.time()
            time.sleep(0.3)
        return None

    def last(self):
        r = self.rows()
        return json.dumps(r[-1])[:900] if r else "nothing written"

    def log(self):
        try:
            with open(os.path.join(self.data, "logs", "hibiq.log")) as f:
                return f.read()
        except OSError:
            return ""

    def end(self):
        up = self.pid()
        with open(self.out) as f:
            out = f.read()
        check(up and "panicked" not in out, f"{self.name}: HibiQ was still running at the end, with no panic")
        if up:
            run(["kill", up])
        for f, to in (("watch.jsonl", "watch.jsonl"), ("logs/hibiq.log", "log.txt")):
            if os.path.exists(os.path.join(self.data, f)):
                shutil.copy(os.path.join(self.data, f), os.path.join(OUT, f"{self.name}-{to}"))
        if not up:
            for f in glob.glob(os.path.expanduser("~/Library/Logs/DiagnosticReports/*ibi*"))[:2]:
                shutil.copy(f, OUT)
        for _ in range(20):
            if not self.pid():
                return
            time.sleep(0.5)
        left = self.pid()
        if left:
            run(["kill", "-9", left])


def demo():
    """starts, stays up, draws: HibiQ's own silent demo song, with no player at all"""
    h = Hibiq("demo", {"demo": True}, HIBIQ_BRIDGE_APP="no-such-player")
    r = h.wait(lambda r: r["page"].get("mode") == "demo" and r["page"].get("lyrics") == "ready", 60)
    check(r, "the app starts and its page runs" if r else f"the app starts and its page runs. Last seen: {h.last()}")
    with open("src/core/demo.ts") as f:
        lines = [flat(x) for x in re.findall(r"^\[\d+:[\d.]+\](.+)$", f.read(), re.M)]
    r = r and h.wait(lambda r: any(len(x) > 8 and x in flat(r["page"]["shown"]) for x in lines), 30)
    check(r, "the page shows a line of the demo song (see demo.jpg)")
    time.sleep(12)
    picture("demo")
    check(f"start {VERSION} tauri darwin" in h.log(), f"the log says version {VERSION} on a Mac")
    h.end()


def place():
    """where Music says it is: ms, when, and how sure"""
    a = now()
    code, said = music("get player position")
    b = now()
    try:
        return float(said.replace(",", ".")) * 1000, (a + b) / 2, (b - a) / 2
    except ValueError:
        note(f"player position: {said}")
        return None


def off(h, playing):
    """how far HibiQ is from Music now, in ms; None when one of them did not answer"""
    at = place()
    r = at and h.wait(lambda r: True, 8)
    if not r:
        return None
    return r["page"]["position"] - (at[0] + (r["t"] - at[1] if playing else 0))


def line_shown(r):
    """the line that belongs to this moment is on the page, and one far from it is not"""
    n = int(max(0, r["page"]["position"]) // (STEP * 1000)) % len(LINES)
    shown = flat(r["page"]["shown"])
    return flat(LINES[n]) in shown and flat(LINES[(n + 15) % len(LINES)]) not in shown


def close(d):
    return d is not None and abs(d) <= NEAR


def say(d):
    return "no answer" if d is None else f"{d:+.0f} ms"


def follow():
    note("sound devices: " + " / ".join(x.strip() for x in run(["system_profiler", "SPAudioDataType"], 60)[1].split("\n") if x.strip())[:600])
    song = os.path.join(tempfile.mkdtemp(prefix="song-"), "song")
    code, said = make_song(song)
    if not check(code == 0, f"the test made its own song {said}".strip()):
        return
    run(["open", "-a", "Music"], 60)
    time.sleep(12)
    picture("music-opened")
    press("Start Listening")
    ok, said = first_word_with_music()
    note(f"Music answers the test: {said}")
    if not check(ok, "macOS lets the test talk to Music" + ("" if ok else ". Following was NOT tested")):
        return picture("music-refused")
    press("Not Now")
    picture("music-ready")
    if not check(add_song(song + ".m4a"), "Music took the test's song into its library" + ("" if songs() else ". Following was NOT tested")):
        return picture("music-without-song")
    for what, to in (("artist", ARTIST), ("name", TITLE), ("album", ALBUM)):
        code, said = music(f'set {what} of track 1 of library playlist 1 to "{to}"')
        if code != 0:
            note(f"{what}: {said}")
    note(f"the song in Music: {music('get {name, artist, album, duration} of track 1 of library playlist 1')[1]}")
    note(f"play: {music('play track 1 of library playlist 1', 40)[1] or 'done'}")
    a = (time.sleep(4), place())[1]
    b = (time.sleep(4), place())[1]
    moved = a and b and (b[0] - a[0]) / (b[1] - a[1])
    picture("music-plays")
    if not check(moved and 0.7 < moved < 1.3, f"Music itself plays the song (its position moves at {moved or 0:.2f} of real time)" + ("" if moved and 0.7 < moved < 1.3 else ". Following was NOT tested")):
        note(f"player state: {music('get player state')[1]}")
        return
    # stopped, not paused: HibiQ must not meet the song before its words are in place
    note(f"stop: {music('stop')[1] or 'done'}")

    h = Hibiq("follow", {"title": TITLE, "artist": ARTIST, "album": ALBUM, "duration": LENGTH, "words": WORDS})
    try:
        r = h.wait(lambda r: r["page"].get("words") == "kept" and r["page"].get("mode") == "desktop", 60, asks=True)
        if not check(r, "HibiQ waits for a player, with the made-up words in its lyrics store" + ("" if r else f". Last seen: {h.last()}")):
            return
        music("play track 1 of library playlist 1", 30)
        # HibiQ's own question comes with its first look at Music, and it waits two minutes for the answer
        r = h.wait(lambda r: (r["heard"] or {}).get("title") == TITLE, 100, asks=True)
        check(r, "HibiQ hears the song from macOS" + ("" if r else f". Last seen: {h.last()}"))
        for x in h.log().split("\n"):
            if "now playing" in x:
                note("HibiQ's log: " + x)
        if not r:
            return picture("not-followed")
        note(f"heard from {r['heard'].get('appId')}, " + ("Music's own answer" if r["heard"].get("volume") is not None else "the system's now playing, not Music itself"))
        r = h.wait(lambda r: r["page"].get("title") == TITLE and r["page"].get("playing"), 15)
        if not check(r, f"HibiQ shows the title: {r and r['page']['title']}" if r else f"HibiQ shows the title. Last seen: {h.last()}"):
            return picture("not-followed")
        q = (time.sleep(5), h.wait(lambda r: True, 8))[1]
        speed = q and (q["page"]["position"] - r["page"]["position"]) / (q["t"] - r["t"])
        check(speed and 0.7 < speed < 1.3, f"its position moves (at {speed or 0:.2f} of real time)")
        d = off(h, True)
        check(close(d), f"and it is where Music is ({say(d)})")
        r = h.wait(line_shown, 15)
        check(r, "the page shows the line for this moment (see following.jpg)" + ("" if r else f". Last seen: {h.last()}"))
        picture("following")
        # the beat comes from the shell's own capture; WebKit's sharing picker would lie over the lyrics
        r = h.wait(lambda r: r["page"].get("audio") not in (None, "off"), 30, asks=True)
        check(r, "the beat hears the Mac's sound" + ("" if r else f". Last seen: {h.last()}"))
        seen = " ".join(w["w"] for line in words_on_screen() for w in line)
        check(seen and "Share a Window" not in seen and "Share This Window" not in seen, "no screen sharing picker lies over it" + ("" if seen else ": the screen could not be read"))

        music("pause")
        r = h.wait(lambda r: not r["page"].get("playing"), 10)
        q = r and (time.sleep(4), h.wait(lambda r: True, 8))[1]
        still = q and abs(q["page"]["position"] - r["page"]["position"])
        check(q and not q["page"]["playing"] and still < 700, "a pause in Music pauses HibiQ" + (f" (it moved {still:.0f} ms in 4 s)" if q else f". It went on. Last seen: {h.last()}"))
        d = off(h, False)
        check(close(d), f"and it rests where Music rests ({say(d)})")
        picture("paused")

        for to in (130, 40):
            music(f"set player position to {to}\nplay")
            r = h.wait(lambda r: r["page"].get("playing") and to * 1000 - NEAR < r["page"]["position"] < (to + 12) * 1000, 10)
            d = r and off(h, True)
            check(r and close(d), f"a jump to {to} s in Music is followed ({say(d)})" + ("" if r else f". Last seen: {h.last()}"))
            check(h.wait(line_shown, 15), f"with the line that belongs there (see jump-{to}.jpg)")
            picture(f"jump-{to}")
    finally:
        h.end()
        music("stop")


def youtube():
    """HibiQ's own YouTube player, asked the way a search result is. YouTube may refuse a data centre: that is no verdict"""
    video = {"video": VIDEO, "title": TITLE, "artist": ARTIST, "album": "", "duration": 3600, "words": WORDS}
    h = Hibiq("youtube", video, HIBIQ_BRIDGE_APP="no-such-player")
    came = lambda r: r["page"].get("youtube") or {}
    seen = []

    def moves(r):
        y = came(r)
        if y and (not seen or seen[-1] != y):
            seen.append(y)
            note(f"YouTube's player: {json.dumps(y)}, HibiQ at {r['page'].get('position') or 0:.0f} ms, playing {r['page'].get('playing')}")
        return y.get("error") is not None or y.get("step") == "onUnreachable" or (r["page"].get("mode") == "mix" and r["page"].get("playing") and r["page"]["position"] > 2000)

    try:
        first = h.wait(moves, 75, asks=True)
        time.sleep(5)
        then = h.wait(lambda r: True, 8)
        picture("youtube")
        for x in h.log().split("\n"):
            if "youtube" in x:
                note("HibiQ's log: " + x)
        y = came(then) if then else {}
        speed = first and then and then["t"] > first["t"] and (then["page"]["position"] - first["page"]["position"]) / (then["t"] - first["t"])
        if y.get("error") == 153 or y.get("step") in (None, "none", "asked"):
            check(False, f"YouTube's player may show in the Mac app: {json.dumps(y)}")
        elif y.get("error") is None and speed and 0.7 < speed < 1.3:
            check(True, f"HibiQ's own YouTube player plays (time at {speed:.2f} of real time, see youtube.jpg)")
            r = h.wait(line_shown, 15)
            check(r, "with the line that belongs there" + ("" if r else f". Last seen: {h.last()}"))
        else:
            check(True, "YouTube's player page loads in the Mac app")
            untested(f"playing a YouTube song: YouTube did not play here ({json.dumps(y)}, see youtube.jpg). It may refuse a data centre")
    finally:
        h.end()


if __name__ == "__main__":
    if os.environ.get("CI") != "true":
        sys.exit("This adds a song to Music and answers macOS's questions. It is for a runner (CI=true) only.")
    APP, OUT = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2])
    os.makedirs(OUT, exist_ok=True)
    TMP = tempfile.mkdtemp(prefix="screen-")
    SCREEN = os.environ.get("MAC_SCREEN") or os.path.join(TMP, "mac-screen")
    code, said = run(["xcrun", "swiftc", "-O", "-o", SCREEN, "tools/mac-screen.swift"], 240)
    check(code == 0, "the test can read the screen" + ("" if code == 0 else f": {said[-600:]}"))
    with open("src-tauri/tauri.macos.conf.json") as f:
        VERSION = json.load(f)["version"]
    for part in (demo, follow, youtube):
        print(f"--- {part.__name__}", flush=True)
        try:
            part()
        except Exception as e:  # one part must not hide what the other found
            check(False, f"{part.__name__} broke off: {type(e).__name__}: {e}")
    bad = sum(not ok for ok, _ in results)
    print(f"{bad} of {len(results)} FAILED" if bad else f"ALL {len(results)} PASS")
    sys.exit(bool(bad))
