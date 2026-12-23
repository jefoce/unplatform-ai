#!/bin/bash
# Packs a built bundle for the app: bash scripts/mlx/pack-bundle.sh <bundle folder> <storage folder>
set -euo pipefail

BUNDLE="${1:?Usage: pack-bundle.sh <bundle folder> <storage folder>}"
OUT="${2:?Usage: pack-bundle.sh <bundle folder> <storage folder>}/mlx-bundle.tar.gz"
HERE="$(cd "$(dirname "$0")" && pwd -P)"

cp "$HERE"/*.py "$BUNDLE/"
tar --exclude __pycache__ --exclude .overrides.txt --exclude .h3-overrides.txt --exclude .lock -czf "$OUT" -C "$BUNDLE" .
shasum -a 256 "$OUT" | cut -d' ' -f1 > "$OUT.sha256"
ls -l "$OUT"
