#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .cache
target=wasm32-unknown-unknown
flags=()
if [[ ! -d "$(rustc --print target-libdir --target "$target")" ]]; then
  # Avoid changing the installed toolchain. Use the local rustup manifest to
  # find the matching standard library and verify it before extracting it.
  release=$(rustc --version | cut -d' ' -f2)
  name="rust-std-$release-$target"
  root="$PWD/.cache/$name/rust-std-$target"
  if [[ ! -d "$root/lib" ]]; then
    manifest="$(rustc --print sysroot)/lib/rustlib/multirust-channel-manifest.toml"
    section=$(grep -F -A5 "[pkg.rust-std.target.$target]" "$manifest")
    url=$(awk -F'"' '/^xz_url / {print $2}' <<<"$section")
    hash=$(awk -F'"' '/^xz_hash / {print $2}' <<<"$section")
    curl --fail -LsS --retry 2 "$url" -o .cache/std.tar.xz
    echo "$hash  .cache/std.tar.xz" | sha256sum -c -
    tar -xJf .cache/std.tar.xz -C .cache
  fi
  flags+=(--sysroot "$root")
fi
rustc --edition=2021 --crate-type=cdylib --target "$target" "${flags[@]}" \
  -C opt-level=3 -C panic=abort -C strip=symbols core/lib.rs -o web/pitch.wasm
