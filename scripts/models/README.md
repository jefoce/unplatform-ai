# Model archives

Maintainer script for the built-in tool model packs.

```bash
node scripts/models/package-models.mjs --self-test
node scripts/models/package-models.mjs --list
node scripts/models/package-models.mjs --discover [term...]
node scripts/models/package-models.mjs
```

`--discover [term...]` prints Hugging Face ONNX candidates and the `sources.json` edit to make, without downloading or writing anything. No term searches `realesrgan`, `real-esrgan`, `anime6b` and `sam2.1`, and an offline run prints `discovery unavailable: <message>`.

The run downloads each resolved model and license to `$UPAI_MODELS_DIR/downloads`,
writes `<id>-<rev>.tar.zst` archives and `manifest.json` to `$UPAI_MODELS_DIR/dist`,
then creates or fills the draft `models-v1` release. Use `--skip-download` to package
what is already on disk and `--no-upload` to stop before GitHub.

`--dir`, `--repo` and `--tag` override `UPAI_MODELS_DIR`, `UPAI_MODELS_REPO` and
`UPAI_MODELS_TAG`. Sources with `"resolved": false` are skipped.
