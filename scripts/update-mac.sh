#!/bin/bash
set -euo pipefail
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
here=$(cd "$(dirname "$0")" && pwd)
cd "$(cat "$here/checkout")"
[[ $1 =~ ^[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}$ ]] || exit 1
[[ $(git branch --show-current) == main && -z $(git status --porcelain) ]] || { echo "Save local changes and switch to main first."; exit 1; }
url=https://github.com/farhadsh1992/cv-autofill-extension.git
git fetch --no-tags "$url" "refs/tags/v$1"
target=$(git rev-parse 'FETCH_HEAD^{commit}')
git fetch --no-tags "$url" refs/heads/main
main=$(git rev-parse FETCH_HEAD)
git merge-base --is-ancestor "$target" "$main"
git merge-base --is-ancestor HEAD "$target"
[[ $(git show "$target:manifest.json" | plutil -extract version raw -) == "$1" ]] || exit 1
git merge --ff-only "$target"
bash "$here/install-safari.sh"
