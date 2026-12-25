#!/usr/bin/env bash
# แทนที่โค้ดของโรงเรียนด้วยรุ่นใหม่ เก็บเฉพาะค่าของโรงเรียนใน wrangler.json
# ใช้โดย .github/workflows/update-from-upstream.yml: apply-update.sh <โค้ดรุ่นใหม่> <repo ของโรงเรียน>
set -euo pipefail
UP="$(cd "$1" && pwd)"; DEST="$(cd "$2" && pwd)"
# ต้องเป็นโค้ดของระบบนี้ทั้งสองฝั่ง ไม่อย่างนั้นหยุดก่อนลบอะไร
test -f "$UP/wrangler.json"; test -f "$UP/src/index.js"
test -f "$DEST/wrangler.json"; test -d "$DEST/.git"
KEEP="$(mktemp)"
cp "$DEST/wrangler.json" "$KEEP"
# .github ไม่ถูกแตะ: โทเคนของ GitHub Actions แก้ไฟล์ workflow ไม่ได้
find "$DEST" -mindepth 1 -maxdepth 1 ! -name .git ! -name .github -exec rm -rf {} +
find "$UP" -mindepth 1 -maxdepth 1 ! -name .git ! -name .github -exec cp -R {} "$DEST/" \;
node "$DEST/scripts/merge-wrangler.mjs" "$KEEP" "$DEST/wrangler.json"
