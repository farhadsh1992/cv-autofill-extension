#!/bin/bash
set -euo pipefail
app="$HOME/Applications/CV AutoFill Updater.app"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
bundle="$work/CV AutoFill Updater.app"
mkdir -p "$bundle/Contents/"{MacOS,Resources}
swiftc scripts/Updater.swift -o "$bundle/Contents/MacOS/Updater"
cp scripts/{install-safari,update-mac}.sh "$bundle/Contents/Resources/"
pwd -P > "$bundle/Contents/Resources/checkout"
cat > "$bundle/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>Updater</string>
<key>CFBundleIdentifier</key><string>com.farhadshad.cvautofill.updater</string>
<key>CFBundleName</key><string>CV AutoFill Updater</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>LSUIElement</key><true/>
<key>CFBundleURLTypes</key><array><dict>
<key>CFBundleURLSchemes</key><array><string>cvautofill-update</string></array>
</dict></array>
</dict></plist>
PLIST
codesign --force --sign - "$bundle"
ditto "$bundle" "$app"
codesign --verify --strict "$app"
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$app"
