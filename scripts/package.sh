#!/bin/bash
set -euo pipefail
version=$(node -p 'require("./manifest.json").version')
mkdir -p dist
git archive --format=zip -o "dist/cv-autofill-$version.zip" HEAD -- LICENSE manifest.json background.js icon.png icons lib options popup shared windows
cp "dist/cv-autofill-$version.zip" dist/farhads-cv-autofill-chrome.zip
