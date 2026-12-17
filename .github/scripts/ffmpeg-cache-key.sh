#!/usr/bin/env bash
# Prints the ffmpeg cache key: version, profile and short sha256 of the flags and versions.
set -euo pipefail

profile=${1:-minimal}

source scripts/ffmpeg/versions.env

if command -v sha256sum >/dev/null 2>&1; then
  hash=$(cat "scripts/ffmpeg/profile-$profile.txt" scripts/ffmpeg/versions.env | sha256sum | cut -c1-12)
else
  hash=$(cat "scripts/ffmpeg/profile-$profile.txt" scripts/ffmpeg/versions.env | shasum -a 256 | cut -c1-12)
fi

printf '%s-%s-%s\n' "$FFMPEG_VERSION" "$profile" "$hash"
