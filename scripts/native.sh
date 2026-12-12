#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .cache
flags=()
libs=(-l asound)
if pkg-config --exists libpipewire-0.3; then
  read -ra flags <<<"$(pkg-config --cflags libpipewire-0.3)"
elif test -f .cache/pw-dev/usr/include/pipewire-0.3/pipewire/filter.h; then
  flags=(-I.cache/pw-dev/usr/include/pipewire-0.3 -I.cache/pw-dev/usr/include/spa-0.2)
fi
if (( ${#flags[@]} )); then
  flags+=(-DWITH_PIPEWIRE)
  libs+=(-C link-arg=-l:libpipewire-0.3.so.0)
fi
cc -std=gnu11 -O3 -Wall -Werror "${flags[@]}" -c native/audio.c -o .cache/audio.o
rustc --edition=2021 -O native/main.rs -C link-arg=.cache/audio.o "${libs[@]}" -o .cache/usb-audio
if (( ${#flags[@]} )); then touch .cache/with-pipewire; else rm -f .cache/with-pipewire; fi
