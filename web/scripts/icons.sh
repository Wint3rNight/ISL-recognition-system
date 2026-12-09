#!/usr/bin/env bash
# Makes the app icons from public/favicon.svg: the 192 and 512 icons (rounded corners), and full-bleed versions for
# Android's maskable icon and Apple's home screen, which crop the corners themselves. Needs rsvg-convert (librsvg).
set -euo pipefail
cd "$(dirname "$0")/.."

src=public/favicon.svg
full=$(mktemp --suffix=.svg)
trap 'rm -f "$full"' EXIT
sed 's/rx="112"/rx="0"/g' "$src" > "$full" # the hand already sits inside the maskable safe circle (40% of the size)

rsvg-convert -w 192 -h 192 "$src" -o public/icons/icon-192.png
rsvg-convert -w 512 -h 512 "$src" -o public/icons/icon-512.png
rsvg-convert -w 512 -h 512 "$full" -o public/icons/maskable-512.png
rsvg-convert -w 180 -h 180 "$full" -o public/icons/apple-touch-icon.png
echo "icons written to public/icons/"
