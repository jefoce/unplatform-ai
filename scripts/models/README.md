# Model archives

Maintainer script for the built-in tool model packs.

```bash
node scripts/models/package-models.mjs --self-test
node scripts/models/package-models.mjs --list
node scripts/models/package-models.mjs --discover [term...]
node scripts/models/package-models.mjs --repo <owner/name>
node scripts/models/package-models.mjs --rebuild-manifest
node scripts/models/package-models.mjs --delete-asset <name>
node scripts/models/package-models.mjs --emit-app-manifest <path>
node scripts/models/package-models.mjs --update-notes
node scripts/models/package-models.mjs
```

`--discover [term...]` prints Hugging Face ONNX candidates and the `sources.json` edit to make, without downloading or writing anything. It searches with `full=true&blobs=true`, filters ONNX locally, and lists each `.onnx` and `.onnx_data` file in MB and exact bytes. `--repo <id>` prints one Hugging Face repo with that file list, the total onnx bytes and a note when fp32 and quantized variants both exist. No term searches `realesrgan`, `real-esrgan`, `anime6b` and `sam2.1`, and an offline run prints `discovery unavailable: <message>`.

The run downloads each resolved model and license to `$UPAI_MODELS_DIR/downloads`,
writes `<id>-<rev>.tar.zst` archives and `manifest.json` to `$UPAI_MODELS_DIR/dist`,
then creates or fills the draft `models-v1` release. Use `--skip-download` to package
what is already on disk and `--no-upload` to stop before GitHub. The release notes
list every model in `manifest.json` and are rewritten before each upload.
`--update-notes` repairs the current draft notes and title from that manifest without packaging.

`pnpm models:pack <id>` rebuilds one pack from `sources.json`, writes its archive and
SPDX `LICENSE` text, prints the archive bytes and sha256, and rewrites the row in
`src/core/models/builtin-models.ts` plus the license URL in `sources.json`. It never
uploads. Use it after editing one source:

```bash
pnpm models:pack yunet
```

Every license id must be an exact SPDX id such as `MIT`, `Apache-2.0` or `BSD-3-Clause`.
A wrong-case id like `mit` fails before packaging. A `notices` array appends the named
upstream license files to the pack `LICENSE`.
A license outside the SPDX list has an id such as `LicenseRef-OpenRAIL-M` and a `file` in
`scripts/models/licenses`, which becomes the pack `LICENSE` word for word.

The release lookup runs `gh release view <tag> --repo <repo> --json tagName,isDraft,assets`.
A nonzero exit counts as absent only when gh says `release not found`, and the run prints
`release: existing draft` or `release: created`. An existing release is never created twice.
`--delete-asset <name>` removes one asset from the draft, for a stale archive without the web UI.

`--rebuild-manifest` reads the release assets and rewrites `manifest.json` from them plus
`sources.json`. Each `<id>-<rev>.tar.zst` asset fills the archive name and size, and its
GitHub `digest` fills the sha256 when present. An asset with no matching source is reported.
`--update-notes` uses this rebuilt manifest when both flags run together, otherwise it reads
`manifest.json`.

`--emit-app-manifest <path>` writes one compact JSON with every manifest model: `id`, `role`,
`tier`, `archiveUrl` (`https://github.com/<repo>/releases/download/<tag>/<asset>`), `archiveBytes`,
`archiveSha256`, `license` and `minFreeMemoryMb` from `sources.json`. It prints a warning for
a model without a floor, and it uses the rebuilt manifest when both flags run together.

`--dir`, `--release-repo` and `--tag` override `UPAI_MODELS_DIR`, `UPAI_MODELS_REPO` and
`UPAI_MODELS_TAG`. Sources with `"resolved": false` are skipped.
