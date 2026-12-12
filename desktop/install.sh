#!/usr/bin/env bash
# Install for the current user only. WebKit keeps progress outside the app.
set -euo pipefail
cd "$(dirname "$0")"
id=io.github.amezal.FretboardLab
data="${XDG_DATA_HOME:-$HOME/.local/share}"
dir="$data/fretboard-lab/app"
entry="$data/applications/$id.desktop"
if [[ "${1:-}" == --remove ]]; then
  if [[ -f "$dir/.lab-install" ]]; then
    rm -f -- "$entry"
    rm -rf -- "$dir"
  fi
  echo "Removed Fretboard Lab. Practice data was kept."
  exit
fi
if [[ -e "$dir" && ! -f "$dir/.lab-install" ]]; then
  echo "Another folder is using $dir. Leaving it alone." >&2
  exit 1
fi
/usr/bin/python3 -c "import gi; gi.require_version('Gtk','3.0'); gi.require_version('WebKit2','4.1')"
node -e 'if (Number(process.versions.node.split(".")[0]) < 18) process.exit(1)'
mkdir -p "$data/applications" "$data/fretboard-lab"
stage=$(mktemp -d "$data/.fretboard.XXXXXX")
trap 'rm -rf -- "$stage"' EXIT
cp -R fretboard-lab install.sh package.json .cache web scripts "$stage/"
touch "$stage/.lab-install"
cat >"$stage/$id.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Fretboard Lab
Comment=Practice guitar with a tuner, metronome and USB amp
Exec="$dir/fretboard-lab"
Icon=$dir/web/pick.svg
StartupWMClass=$id
Terminal=false
Categories=AudioVideo;Audio;Music;
Keywords=Guitar;Practice;Fretboard;Tuner;Amp;
EOF
if command -v desktop-file-validate >/dev/null; then desktop-file-validate "$stage/$id.desktop"; fi
if [[ -d "$dir" ]]; then mv "$dir" "$stage/previous"; fi
if ! mv "$stage" "$dir"; then
  if [[ -d "$stage/previous" ]]; then mv "$stage/previous" "$dir"; fi
  exit 1
fi
install -m644 "$dir/$id.desktop" "$entry"
rm -rf -- "$dir/previous"
echo "Installed Fretboard Lab at $entry"
