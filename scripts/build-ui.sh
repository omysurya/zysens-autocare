#!/usr/bin/env bash
# Bundle + minify the static UI into dist/ (release builds only).
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf dist && mkdir dist
npx --yes esbuild@0.24.2 ui/main.js --bundle --minify --format=esm --target=es2020 --legal-comments=none --outfile=dist/main.js
npx --yes esbuild@0.24.2 ui/styles.css --minify --legal-comments=none --outfile=dist/styles.css
cp ui/index.html dist/index.html
