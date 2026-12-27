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


# macOS asks "X wants access to control Music" in a window of UserNotificationCenter. The question is written down first,
# then answered as a person would. A question about anything else is written down and left alone.
QUESTION = """
tell application "System Events"
  if not (exists process "UserNotificationCenter") then return ""
  tell process "UserNotificationCenter"
    if (count of windows) is 0 then return ""
    set said to ""
    repeat with e in (entire contents of window 1)
      try
        if class of e is static text then set said to said & (value of e) & " "
      end try
    end repeat
    return "asks: " & said
  end tell
end tell"""
ALLOW = """
tell application "System Events" to tell process "UserNotificationCenter"
  repeat with b in {"Allow", "OK"}
    if exists button (b as text) of window 1 then
      click button (b as text) of window 1
      return "pressed " & b
    end if
  end repeat
  return "has no Allow or OK button; buttons: " & (name of every button of window 1 as text)
end tell"""
asked = []


def answer():
    code, said = run(["osascript", "-e", QUESTION], 10)
    if code != 0:
        if said not in asked:
            asked.append(said)
            note(f"looking for a question: {said}")
        return
    if not said:
        return
    if said not in asked:
        asked.append(said)
        picture(f"question-{len(asked)}")
        note(f"macOS {said}")
    if "Music" in said or said == "asks:":
        note(f"the test {run(['osascript', '-e', ALLOW], 10)[1]}")


def music(script, secs=20):
    return run(["osascript", "-e", f'tell application "Music"\n{script}\nend tell'], secs)


def first_word_with_music():
    # something only Music itself can answer: its version may be read without asking it, and then no question comes
    p = subprocess.Popen(["osascript", "-e", 'tell application "Music" to get player state'], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, stdin=subprocess.DEVNULL)
    until = time.time() + 90
    while p.poll() is None and time.time() < until:
        time.sleep(2)
        if p.poll() is None:
            answer()
    if p.poll() is None:
        p.kill()
        return False, "no answer within 90 s"
    return p.returncode == 0, p.stdout.read().strip()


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
            if asks and time.time() - looked > 2:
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
    run(["open", "-g", "-a", "Music"], 60)
    time.sleep(10)
    picture("music-opened")
    ok, said = first_word_with_music()
    note(f"Music answers the test: {said}")
    if not check(ok, "macOS lets the test talk to Music" + ("" if ok else ". Following was NOT tested")):
        return picture("music-refused")
    note("add: " + run(["osascript", "-e", f'set f to POSIX file "{song}.m4a"\ntell application "Music" to add f'], 90)[1])
    time.sleep(4)
    code, said = music(f'set t to track 1 of library playlist 1\nset name of t to "{TITLE}"\nset artist of t to "{ARTIST}"\nset album of t to "{ALBUM}"\nset song repeat to off\nplay t\nreturn (name of t) & ", " & (duration of t)', 60)
    note(f"the song in Music: {said}")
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


if __name__ == "__main__":
    if os.environ.get("CI") != "true":
        sys.exit("This adds a song to Music and answers macOS's questions. It is for a runner (CI=true) only.")
    APP, OUT = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2])
    os.makedirs(OUT, exist_ok=True)
    with open("src-tauri/tauri.macos.conf.json") as f:
        VERSION = json.load(f)["version"]
    for part in (demo, follow):
        print(f"--- {part.__name__}", flush=True)
        try:
            part()
        except Exception as e:  # one part must not hide what the other found
            check(False, f"{part.__name__} broke off: {type(e).__name__}: {e}")
    bad = sum(not ok for ok, _ in results)
    print(f"{bad} of {len(results)} FAILED" if bad else f"ALL {len(results)} PASS")
    sys.exit(bool(bad))
