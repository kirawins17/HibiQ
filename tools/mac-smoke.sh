#!/bin/bash
# On a Mac runner: is the built app whole, is its disk image, what does Gatekeeper say, and does it start, draw and follow
# Apple's Music app (tools/mac-follow.py)? Every part runs, whatever the one before it found; the end says what failed.
# Pictures, logs and results.txt are kept with the run in mac-smoke/.   bash tools/mac-smoke.sh
set -u
bundle="$PWD/src-tauri/target/universal-apple-darwin/release/bundle"
app="$bundle/macos/HibiQ.app"
out="$PWD/mac-smoke"
rm -rf "$out"; mkdir -p "$out"
bad=0
# a command that asks something on the screen would wait for good: it gets this many seconds
limit() { perl -e 'alarm shift; exec @ARGV or exit 127' "$@"; }
ok() { # <exit code> <what>
  if [ "$1" -eq 0 ]; then set -- PASS "$2"; else bad=$((bad + 1)); set -- FAIL "$2"; fi
  echo "$1 $2" | tee -a "$out/results.txt"
}
# written down, not judged: an app Apple has not signed is expected to be refused
said() { # <what> <command...>
  local what="$1" text code; shift
  text="$(limit 60 "$@" 2>&1)"; code=$?
  echo "$what (exit $code): $text" | tee -a "$out/gatekeeper.txt"
}

echo "--- the app"
sw_vers | tee "$out/system.txt"; uname -m | tee -a "$out/system.txt"
[ -d "$app" ]; ok $? "the build made HibiQ.app"
archs="$(lipo -archs "$app"/Contents/MacOS/*)"
case "$archs" in *arm64*x86_64*|*x86_64*arm64*) ok 0 "it holds both chips ($archs)";; *) ok 1 "it holds both chips ($archs)";; esac
want="$(python3 -c 'import json; print(json.load(open("src-tauri/tauri.macos.conf.json"))["version"])')"
got="$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' "$app/Contents/Info.plist")"
[ "$got" = "$want" ]; ok $? "its version is $want (found $got)"
codesign --verify --deep --strict --verbose=2 "$app" > "$out/codesign.txt" 2>&1; ok $? "its signature is whole (codesign --verify --deep --strict)"
codesign -dv --entitlements - "$app" >> "$out/codesign.txt" 2>&1; cat "$out/codesign.txt"

echo "--- the disk image"
dmg="$(ls "$bundle"/dmg/*.dmg | head -1)"
work="$(mktemp -d)"; disk="$work/disk"; mkdir "$disk"
limit 120 hdiutil attach -nobrowse -readonly -mountpoint "$disk" "$dmg" > /dev/null; ok $? "the dmg opens ($(basename "$dmg"), $(du -h "$dmg" | cut -f1 | tr -d ' '))"
[ -d "$disk/HibiQ.app" ] && [ -L "$disk/Applications" ]; ok $? "it holds HibiQ and the way to Applications"
codesign --verify --deep --strict "$disk/HibiQ.app"; ok $? "the app in it is whole"
ditto "$disk/HibiQ.app" "$work/HibiQ.app"
limit 60 hdiutil detach "$disk" > /dev/null || true

echo "--- starting, drawing, following"
CI="${CI:-}" python3 tools/mac-follow.py "$app" "$out"; follow=$?
[ "$follow" -eq 0 ] || bad=$((bad + 1))

echo "--- Gatekeeper (written down, not judged)"
said "Gatekeeper is" spctl --status
said "the app as built" spctl -a -vv -t exec "$app"
# as if a browser had brought it: the mark macOS puts on a download
mark="0081;$(printf %x "$(date +%s)");Safari;"
cp "$dmg" "$work/HibiQ.dmg"
xattr -w com.apple.quarantine "$mark" "$work/HibiQ.dmg"
xattr -r -w com.apple.quarantine "$mark" "$work/HibiQ.app"
said "the dmg as a download" spctl -a -vv -t open --context context:primary-signature "$work/HibiQ.dmg"
said "the app as a download" spctl -a -vv -t exec "$work/HibiQ.app"
said "opening the downloaded app" open "$work/HibiQ.app"
sleep 12
screencapture -x -t jpg "$out/gatekeeper.jpg" || true
# the end of the path is enough: macOS may run a downloaded app from a place of its own
if pid="$(pgrep -f 'HibiQ.app/Contents/MacOS/')"; then
  echo "the downloaded app: started" | tee -a "$out/gatekeeper.txt"; kill $pid
else
  echo "the downloaded app: not started; gatekeeper.jpg shows what a person sees" | tee -a "$out/gatekeeper.txt"
fi

echo "--- result"
cat "$out/results.txt"
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  { echo '### HibiQ on a Mac runner'; echo '```'; cat "$out/results.txt"; echo; cat "$out/macos-said.txt" "$out/gatekeeper.txt" 2>/dev/null; echo '```'; } >> "$GITHUB_STEP_SUMMARY"
fi
[ "$bad" -eq 0 ]
