#!/bin/bash
# Refresh the existing development-signed Safari wrapper without changing its identity.
set -euo pipefail
version=$(/usr/bin/plutil -extract version raw manifest.json)
[[ $version =~ ^[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}$ ]] || exit 1
app="$HOME/Applications/Farhad's CV AutoFill.app"
ext="Contents/PlugIns/Farhad's CV AutoFill Extension.appex"
team=$(/usr/bin/codesign -dv "$app" 2>&1 | sed -n 's/^TeamIdentifier=//p')
[[ $team =~ ^[A-Z0-9]{10}$ ]] || { echo "A signed Safari wrapper is required"; exit 1; }
stage=$(mktemp -d "$HOME/Applications/.cv-build.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
codesign -d --extract-certificates="$stage/cert" "$app"
identity=$(shasum -a 1 "$stage/cert0" | awk '{print $1}')
next="$stage/next.app"
ditto "$app" "$next"
res="$next/$ext/Contents/Resources"
for item in manifest.json background.js icon.png icons lib options popup shared windows LICENSE; do
  [[ -e "$item" && ! -L "$item" ]] || exit 1
  if [[ -d "$item" ]]; then
    /usr/bin/rsync -r --delete --exclude=.DS_Store "$item/" "$res/$item/"
  else
    cp "$item" "$res/$item"
  fi
done
for bundle in "$next/$ext" "$next"; do
  plutil -replace CFBundleShortVersionString -string "$version" "$bundle/Contents/Info.plist"
  plutil -replace CFBundleVersion -string "$version" "$bundle/Contents/Info.plist"
  codesign --force --sign "$identity" --preserve-metadata=entitlements,flags,runtime "$bundle"
done
codesign --verify --deep --strict "$next"
backup="$HOME/Library/Application Support/CV AutoFill Updater"
mkdir -p "$backup"
ditto -c -k --keepParent "$app" "$backup/Previous-$(date +%Y%m%d-%H%M%S).zip"
# Keep the registered application at its original path.
mv "$app" "$stage/old.app"
if ! mv "$next" "$app"; then mv "$stage/old.app" "$app"; exit 1; fi
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$app"
pluginkit -a "$app/$ext"
