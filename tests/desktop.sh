#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
bash desktop/build.sh
if [[ -x .cache/desktop-tools/usr/bin/Xvfb ]]; then
  export PATH="$PWD/.cache/desktop-tools/usr/bin:$PATH"
fi
profile=$(mktemp -d "$PWD/.cache/desktop-test.XXXXXX")
trap 'rm -rf -- "$profile"' EXIT
export HOME="$profile" XDG_DATA_HOME="$profile/data" XDG_CACHE_HOME="$profile/cache"
export XDG_CONFIG_HOME="$profile/config" XDG_RUNTIME_DIR="$profile/run"
mkdir -m700 "$XDG_RUNTIME_DIR"
export LAB_AUDIO_TEST=1 GDK_BACKEND=x11 XDG_SESSION_TYPE=x11
echo "pcm.default { type null }" > "$profile/null.conf"
export ALSA_CONFIG_PATH="$profile/null.conf" ALSOFT_DRIVERS=null GST_AUDIO_SINK=fakesink
export PULSE_SERVER="unix:$profile/no-sound" PIPEWIRE_REMOTE="test-only"
unset DBUS_SESSION_BUS_ADDRESS SESSION_MANAGER WAYLAND_DISPLAY
xvfb-run -a -s '-screen 0 1580x980x24' /usr/bin/dbus-run-session -- bash -eu <<'TEST'
id=io.github.amezal.FretboardLab
bash .cache/desktop/FretboardLab/install.sh
# Exercise the actual desktop menu entry and ensure a second launch reuses it.
gtk-launch "$id"
for i in {1..50}; do
  if gapplication list-actions "$id" 2>/dev/null | grep -q quit; then break; fi
  sleep .1
done
gtk-launch "$id"
sleep 1
gapplication action "$id" quit
sleep .5
/usr/bin/python3 tests/desktop.py
bash .cache/desktop/FretboardLab/install.sh
/usr/bin/python3 tests/desktop.py --reopen
bash .cache/desktop/FretboardLab/install.sh --remove
test ! -e "$XDG_DATA_HOME/applications/$id.desktop"
TEST
