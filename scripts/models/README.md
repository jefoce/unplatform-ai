# Model archives

Maintainer script for the built-in tool model packs.

```bash
node scripts/models/package-models.mjs --self-test
node scripts/models/package-models.mjs --list
node scripts/models/package-models.mjs --discover [term...]
node scripts/models/package-models.mjs --repo <owner/name>
node scripts/models/package-models.mjs --rebuild-manifest
node scripts/models/package-models.mjs --update-notes
node scripts/models/package-models.mjs
```

`--discover [term...]` prints Hugging Face ONNX candidates and the `sources.json` edit to make, without downloading or writing anything. It searches with `full=true&blobs=true`, filters ONNX locally, and lists each `.onnx` and `.onnx_data` file in MB and exact bytes. `--repo <id>` prints one Hugging Face repo with that file list, the total onnx bytes and a note when fp32 and quantized variants both exist. No term searches `realesrgan`, `real-esrgan`, `anime6b` and `sam2.1`, and an offline run prints `discovery unavailable: <message>`.

The run downloads each resolved model and license to `$UPAI_MODELS_DIR/downloads`,
writes `<id>-<rev>.tar.zst` archives and `manifest.json` to `$UPAI_MODELS_DIR/dist`,
then creates or fills the draft `models-v1` release. Use `--skip-download` to package
what is already on disk and `--no-upload` to stop before GitHub. The release notes
list every model in `manifest.json` and are rewritten before each upload.
`--update-notes` repairs the current draft from that manifest without packaging.

`--rebuild-manifest` reads `gh release view <tag> --repo <repo> --json assets` and rewrites
`manifest.json` from the release archives plus `sources.json`. Each `<id>-<rev>.tar.zst`
asset fills the archive name and size, and its GitHub `digest` fills the sha256 when present.
An asset with no matching source is reported. `--update-notes` uses this rebuilt manifest when
both flags run together, otherwise it reads `manifest.json`.

`--dir`, `--release-repo` and `--tag` override `UPAI_MODELS_DIR`, `UPAI_MODELS_REPO` and
`UPAI_MODELS_TAG`. Sources with `"resolved": false` are skipped.
