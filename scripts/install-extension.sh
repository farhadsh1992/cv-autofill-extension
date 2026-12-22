#!/bin/bash
# Install the extension files from a folder (a downloaded release or this checkout)
# into the installed copy that Orion and Ishtar load, then refresh the Safari app.
# The installed copy never points back at the source folder, so the checkout can move.
set -euo pipefail
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
here=$(cd "$(dirname "$0")" && pwd)
src=$(cd "${1:-.}" && pwd -P)
dest="$HOME/Library/Application Support/CV AutoFill Updater/Extension"
version=$(plutil -extract version raw "$src/manifest.json")
[[ $version =~ ^[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}$ ]] || { echo "Invalid manifest version"; exit 1; }
mkdir -p "$(dirname "$dest")"
stage=$(mktemp -d "$(dirname "$dest")/.extension.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
mkdir "$stage/new"
for item in manifest.json background.js icon.png icons lib options popup shared windows LICENSE; do
  [[ -e "$src/$item" && ! -L "$src/$item" ]] || { echo "Missing $item"; exit 1; }
  if [[ -d "$src/$item" ]]; then
    rsync -r --exclude=.DS_Store "$src/$item/" "$stage/new/$item/"
  else
    cp "$src/$item" "$stage/new/$item"
  fi
done
[[ -z $(find "$stage/new" -type l) ]] || { echo "Links are not allowed in the extension"; exit 1; }
chmod -R u=rwX,go=rX "$stage/new"
# Swap in place so the browsers keep the same path (and the same saved data).
[[ -d $dest ]] && mv "$dest" "$stage/old"
if ! mv "$stage/new" "$dest"; then
  [[ -d $stage/old ]] && mv "$stage/old" "$dest"
  exit 1
fi
echo "Installed B $version for Orion and Ishtar: $dest"
cd "$dest"
bash "$here/install-safari.sh"
echo "Installed B $version for Safari"
