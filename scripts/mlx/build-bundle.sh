#!/bin/bash
# Builds the Apple Silicon engine bundle: bash scripts/mlx/build-bundle.sh <output folder>
# A pinned Python, pinned packages and the worker, with no links and no PyTorch.
set -euo pipefail

OUT="${1:?Usage: build-bundle.sh <output folder>}"
HERE="$(cd "$(dirname "$0")" && pwd -P)"
PYTHON_VERSION=3.12
MFLUX_VERSION=0.25.0

if [ -e "$OUT" ]; then
  echo "$OUT already exists. Pick a new folder."
  exit 1
fi

uv python install "$PYTHON_VERSION" >/dev/null
BASE="$(uv python find --managed-python "$PYTHON_VERSION")"
BASE_ROOT="$(cd "$(dirname "$BASE")/.." && pwd -P)"

mkdir -p "$OUT"
# -L turns links into files, so the app's archive reader can stay strict.
cp -RL "$BASE_ROOT" "$OUT/python"

# mflux lists torch (which also brought jinja2), and only opens PyTorch files with it. The app refuses those files.
OVERRIDES="$OUT/.overrides.txt"
echo "torch ; sys_platform == 'never'" > "$OVERRIDES"
uv pip install --quiet --python "$OUT/python/bin/python3.12" --target "$OUT/site-mflux" \
  --only-binary :all: --override "$OVERRIDES" "mflux==$MFLUX_VERSION" "jinja2==3.1.6"

cp "$HERE/worker.py" "$OUT/worker.py"
du -sm "$OUT"
