#!/bin/bash
# Download a published GitHub release, check its SHA-256 and install it for
# Orion, Ishtar and Safari. Needs no local checkout.
set -euo pipefail
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
here=$(cd "$(dirname "$0")" && pwd)
version=${1:-}
[[ $version =~ ^[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}$ ]] || { echo "Invalid version"; exit 1; }
repo=farhadsh1992/cv-autofill-extension
asset="cv-autofill-$version.zip"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
curl -fsSL --proto =https --max-time 60 -H "Accept: application/vnd.github+json" \
  "https://api.github.com/repos/$repo/releases/tags/v$version" -o "$work/release.json"
[[ $(plutil -extract draft raw -o - "$work/release.json") == false ]] || { echo "Release v$version is not published"; exit 1; }
digest=""
count=$(plutil -extract assets raw -o - "$work/release.json")
for ((i = 0; i < count; i++)); do
  if [[ $(plutil -extract "assets.$i.name" raw -o - "$work/release.json") == "$asset" ]]; then
    digest=$(plutil -extract "assets.$i.digest" raw -o - "$work/release.json")
  fi
done
[[ $digest =~ ^sha256:[0-9a-f]{64}$ ]] || { echo "Release v$version has no checksummed $asset"; exit 1; }
curl -fsSL --proto =https --max-time 300 --max-filesize 52428800 \
  "https://github.com/$repo/releases/download/v$version/$asset" -o "$work/$asset"
[[ $(shasum -a 256 "$work/$asset" | awk '{print $1}') == "${digest#sha256:}" ]] || { echo "Checksum mismatch for $asset"; exit 1; }
mkdir "$work/ext"
ditto -x -k "$work/$asset" "$work/ext"
[[ $(plutil -extract version raw "$work/ext/manifest.json") == "$version" ]] || { echo "Release contents are not B $version"; exit 1; }
bash "$here/install-extension.sh" "$work/ext"
