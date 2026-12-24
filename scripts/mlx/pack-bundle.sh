#!/bin/bash
# Packs a built bundle: bash scripts/mlx/pack-bundle.sh <bundle folder> <storage folder>
# Writes the size and hashes into src/core/mlx/engine-release.json. Raise "version" there first when
# anyone already has the current one. For a release, upload the archive and set "archiveUrl".
set -euo pipefail

BUNDLE="${1:?Usage: pack-bundle.sh <bundle folder> <storage folder>}"
OUT="${2:?Usage: pack-bundle.sh <bundle folder> <storage folder>}/mlx-bundle.tar.gz"
HERE="$(cd "$(dirname "$0")" && pwd -P)"
RELEASE="$HERE/../../src/core/mlx/engine-release.json"

cp "$HERE"/*.py "$BUNDLE/"
tar --exclude __pycache__ --exclude .overrides.txt --exclude .h3-overrides.txt --exclude .lock -czf "$OUT" -C "$BUNDLE" .

python3 - "$OUT" "$HERE" "$RELEASE" <<'PY'
import hashlib, json, os, pathlib, sys

archive, scripts, release = sys.argv[1:]
data = json.load(open(release))
worker = hashlib.sha256()

for file in sorted(pathlib.Path(scripts).glob("*.py")):
    worker.update(file.read_bytes())

with open(archive, "rb") as file:
    data["archiveSha256"] = hashlib.file_digest(file, "sha256").hexdigest()

data["archiveBytes"] = os.path.getsize(archive)
data["workerSha256"] = worker.hexdigest()

with open(release, "w") as file:
    json.dump(data, file, indent=2)
    file.write("\n")

print(json.dumps(data, indent=2))
PY
