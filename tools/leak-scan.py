"""Fails when a tracked file holds a key, a private email address or somebody's own folder.   python tools/leak-scan.py"""
import re, subprocess, sys

KEY = re.compile(rb'(?<![A-Za-z0-9+/])(?:sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{35}(?![A-Za-z0-9+/])|eyJ[A-Za-z0-9_-]{15,}\.eyJ|sb_(?:secret|publishable)_\w+|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w+|xox[bp]-\w+|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY)')
MAIL = re.compile(rb'[A-Za-z0-9._%+-]{2,}@(?:gmail|outlook|hotmail|icloud|yahoo|proton|live)\.[a-z]+', re.I)
BASE = re.compile(rb'https://[a-z]{20}\.supabase\.co')
HOME = re.compile(rb'(?:[A-Za-z]:(?:\\\\|\\|/)Users(?:\\\\|\\|/)|/Users/|/home/)([A-Za-z~][\w .~-]*)')
MADE_UP = {b'someone', b'John Smith', b'~', b'you', b'me'}  # used by the tests of the log cleaner

hits = 0
files = subprocess.run(['git', 'ls-files', '-z'], capture_output=True, check=True).stdout.split(b'\0')
for path in filter(None, files):
    data = open(path, 'rb').read()
    found = [m.start() for r in (KEY, MAIL, BASE) for m in r.finditer(data)]
    if b'\0' not in data:
        found += [m.start() for m in HOME.finditer(data) if m[1].strip() not in MADE_UP]
    for at in found:  # the place only: this log is public
        hits += 1
        print(f'{path.decode()}:{data.count(10, 0, at) + 1}')
print(f'{len(files) - 1} files, {hits} hits')
sys.exit(bool(hits))
