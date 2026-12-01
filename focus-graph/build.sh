#!/bin/sh
# Builds static/build from page/index.html.
# Forge Custom UI blocks inline scripts, so the inline <script> moves to app.js; inline styles stay
# (allowed by permissions.content.styles). bridge.js (src/bridge-entry.js + @forge/bridge) reads the site's
# Focus through the resolver in src/index.js, then loads app.js.
set -e
cd "$(dirname "$0")"
SRC=page/index.html
OUT=static/build
rm -rf "$OUT"; mkdir -p "$OUT"
python3 - "$SRC" "$OUT" <<'PY'
import sys, re
src, out = sys.argv[1], sys.argv[2]
s = open(src).read()
m = re.search(r'<script>\n(.*?)</script>', s, re.S)
open(out + '/app.js', 'w').write(m.group(1))
s = s[:m.start()] + '<script src="./bridge.js"></script>' + s[m.end():]
open(out + '/index.html', 'w').write(s)
PY
node_modules/.bin/esbuild src/bridge-entry.js --bundle --format=iife --minify --outfile="$OUT/bridge.js" --log-level=warning
ls -la "$OUT"
