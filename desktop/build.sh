#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
bash scripts/build.sh
bash scripts/native.sh
app=.cache/desktop/FretboardLab
mkdir -p .cache/desktop
stage=$(mktemp -d .cache/desktop/build.XXXXXX)
trap 'rm -rf -- "$stage"' EXIT
mkdir -p "$stage"/{web/fonts,scripts,.cache}
install -m755 desktop/{fretboard-lab,install.sh} "$stage/"
install -m755 .cache/usb-audio "$stage/.cache/"
if [[ -f .cache/with-pipewire ]]; then touch "$stage/.cache/with-pipewire"; fi
install -m644 scripts/{serve,linux}.js "$stage/scripts/"
echo '{"type":"module"}' > "$stage/package.json"
install -m644 web/{*.js,*.css,index.html,pick.svg,pitch.wasm} "$stage/web/"
install -m644 web/fonts/{*.woff2,*-LICENSE.txt} "$stage/web/fonts/"
sed -i 's/<html lang="en">/<html lang="en" data-desktop>/' "$stage/web/index.html"
rm -rf -- "$app"
mv "$stage" "$app"
archive=".cache/desktop/FretboardLab-linux-$(uname -m).tar.gz"
tar -C .cache/desktop -czf "$archive" FretboardLab
echo "Built $archive"
