#!/usr/bin/env bash
# Test an isolated PipeWire server with no hardware modules.
set -euo pipefail
cd "$(dirname "$0")/.."
bash scripts/native.sh
node --test tests/local-stream.js
cc -O2 -Wall -Werror tests/null-pcm.c -lasound -lm -o .cache/test-null
echo "pcm.null { type null }" > .cache/test-null.conf
null_result=$(ALSA_CONFIG_PATH="$PWD/.cache/test-null.conf" .cache/test-null)
# Repeated simulated overruns must identify capture (Linux EPIPE = 32).
grep -qx 'failure read 32' <<<"$null_result"
grep -v '^failure ' <<<"$null_result"
if ! test -e .cache/with-pipewire; then
  echo 'The graph test requires PipeWire development headers.' >&2
  exit 1
fi
if pkg-config --exists libpipewire-0.3; then
  read -ra flags <<<"$(pkg-config --cflags libpipewire-0.3)"
else
  flags=(-I.cache/pw-dev/usr/include/pipewire-0.3 -I.cache/pw-dev/usr/include/spa-0.2)
fi
cc -O2 -Wall -Werror "${flags[@]}" tests/virtual-usb.c -l:libpipewire-0.3.so.0 -lm -o .cache/virtual-usb
dir=$(mktemp -d "$PWD/.cache/lab.XXXXXX")
export PIPEWIRE_RUNTIME_DIR="$dir" XDG_RUNTIME_DIR="$dir" PIPEWIRE_REMOTE=fretboard-test
pipewire -c "$PWD/tests/audio-lab.conf" &
server=$!
cleanup() {
  for pid in "${amp:-}" "${virt:-}" "$server"; do
    if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; fi
  done
  wait || true
  rm -rf -- "$dir"
}
trap cleanup EXIT
wait_for() {
  for attempt in {1..80}; do
    if "$@"; then return; fi
    sleep .04
  done
  echo 'Test graph failed to start.' >&2
  exit 1
}
wait_for test -S "$dir/fretboard-test"
.cache/virtual-usb > "$dir/output" &
virt=$!
for period in 128 64 256; do
  mkfifo "$dir/controls-$period"
  exec 3<>"$dir/controls-$period"
  .cache/usb-audio pipewire guitar-lab "$period" <&3 > "$dir/notes-$period" &
  amp=$!
  wait_for grep -q ports "$dir/notes-$period"
  pw-link guitar-lab:amp fake-out:playback_AUX0
  pw-link guitar-lab:amp fake-out:playback_AUX1
  pw-link fake-in:capture_AUX1 guitar-lab:guitar
  echo '15 58 20' >&3
  # A new marker is emitted once per simulated second.
  wait_for grep -Eq "^$period 0 0\\.0[1-9][0-9]* 0$" "$dir/output"
  grep -Eq "^\\[$period,.*,(195\\.9|196\\.0)" "$dir/notes-$period"
  echo "$period frames: channel 2 G3, both speakers match, marker in same block"
  echo '15 58 0' >&3
  wait_for grep -q "^$period -1 0.000000 0$" "$dir/output"
  echo 'Mute verified'
  kill "$amp"
  wait "$amp" || true
  exec 3>&-
  amp=''
done
