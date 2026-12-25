# Development

## 1. Requirements

| Tool                     | Version                                                                   |
| ------------------------ | ------------------------------------------------------------------------- |
| Node                     | 24 (repo pins 24.22.1 in the desktop build)                               |
| pnpm                     | 10 or newer (repo pins 12.14.0)                                           |
| Rust                     | stable via [rustup](https://rustup.rs), 1.90 or newer for the desktop app |
| Xcode Command Line Tools | macOS desktop builds                                                      |
| zstd                     | 1.5 or newer, packs the desktop server archive                            |

## 2. First run

```bash
pnpm install
cp .env.example .env.local
```

Set `OPENROUTER_MOCK=1` in `.env.local` for local work, then:

```bash
pnpm dev
```

The dev server binds to 127.0.0.1:3000. Data goes to `~/.unplatform-ai` unless `STORAGE_ROOT` overrides it.

### Run in the browser

Every server start prints its session URL as its own block:

```text
[unplatform-ai] open http://127.0.0.1:3000/session#t=<token>
```

Open that link once. It sets the session cookie, and the page then loads at `/`. The token is stored at `$STORAGE_ROOT/browser-session` with mode 0600 and reused across restarts, so the same cookie keeps working after `pnpm dev` restarts. Opening `http://localhost:3000/` redirects to `127.0.0.1`, where the cookie lives.

Use `STORAGE_ROOT` to keep a separate dev data root:

```bash
STORAGE_ROOT=~/dev/unplatform-ai-data pnpm dev
```

The desktop app and `pnpm dev` both use `~/.unplatform-ai` by default and share the instance lock. The second one exits with code 75 by design, so quit the other first or point one at its own `STORAGE_ROOT`.

## 3. Scripts

| Script                 | Action                                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------------------------ |
| `pnpm dev`             | Next dev server on 127.0.0.1                                                                           |
| `pnpm build`           | Production build, standalone output                                                                    |
| `pnpm start`           | Run the production build                                                                               |
| `pnpm lint`            | ESLint                                                                                                 |
| `pnpm format`          | Prettier, writes                                                                                       |
| `pnpm format:check`    | Prettier, check only                                                                                   |
| `pnpm test`            | Vitest, all suites, once                                                                               |
| `pnpm typecheck`       | `tsc --noEmit`                                                                                         |
| `pnpm deps`            | dependency-cruiser over `src`                                                                          |
| `pnpm deps:graph`      | Write the dependency graph to `docs/deps.mmd`                                                          |
| `pnpm knip`            | Unused files, exports and dependencies                                                                 |
| `pnpm desktop:prepare` | Build and stage the server, Node and ffmpeg sidecars                                                   |
| `pnpm desktop:dev`     | Tauri window against the dev server, no sidecar                                                        |
| `pnpm desktop:build`   | Installers for the current platform: dmg on macOS, NSIS on Windows, AppImage, deb and rpm on Linux     |
| `pnpm desktop:test-build` | macOS app for desktop tests: WebDriver port, scripted file dialogs, own bundle id. Never ship it      |
| `pnpm ffmpeg:build`    | Build the pinned GPL ffmpeg into the local cache                                                       |
| `pnpm node:build`      | Build the small-ICU Node sidecar into the local cache                                                  |
| `pnpm notices`         | Regenerate the notices and `THIRD_PARTY_LICENSES.txt.gz`, copy them and LICENSE into resources         |
| `pnpm size:report`     | Print the bundled app size report and check the budget                                                 |
| `pnpm size:baseline`   | Regenerate `scripts/size-baseline.json` from the current bundle                                        |
| `pnpm smoke`           | Run the smoke test against the bundled app. `SMOKE_STAGED=1` runs the staged tree instead              |
| `pnpm engines:smoke`   | Run every installed built-in ONNX model through its engine and a sanity check. Needs models, not in CI |
| `pnpm perf:idle`       | Record ten seconds of idle style, layout and paint work per tab against the production build           |
| `pnpm tauri`           | Pass a command to the Tauri CLI                                                                        |

## 4. Mock modes

| Variable                 | Effect                                                                                                                                                                                                                  |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OPENROUTER_MOCK=1`      | Local timeline. Pending for 3 s (`MOCK_QUEUE_MS`), in progress for 6 s (`MOCK_GENERATE_MS`), then a locally generated video. No API key needed and no cost.                                                             |
| `CUSTOM_ENDPOINT_MOCK=1` | In-process upai/1 endpoint mock read from `docs/protocol/upai-1/fixtures`, and it skips the custom endpoint upload network. No ComfyUI or Python.                                                                       |
| `REMOTE_MOCK=1`          | Local R2 replacement, only honored together with mock OpenRouter. Links point at the local server.                                                                                                                      |
| `REMOTE_MOCK_MBPS`       | Throttles mock uploads, default 20.                                                                                                                                                                                     |
| `REMOTE_MOCK=fail`       | Every mock upload fails.                                                                                                                                                                                                |
| `[fail]` in the prompt   | Mock job ends as failed.                                                                                                                                                                                                |
| `UPSCALE_MOCK=1`         | Upscaling resizes each tile with sharp cubic and needs no model pack.                                                                                                                                                   |
| `MATTING_MOCK=1`         | Background removal returns the same soft mask on every run, bright center and fading border. No model pack.                                                                                                             |
| `VIDEO_TOOL_MOCK=1`      | Video upscale copies each frame without a model. Background removal uses the deterministic matting mask, composites over green and encodes H.264, so the container, frame rate, frame count and audio still round trip. |
| `SEGMENT_MOCK=1`         | Click segmentation returns a circle around the first positive point. The mask editor works without the pack.                                                                                                            |
| `RESTORE_MOCK=1`         | Restore runs with stub faces, denoise and colorize engines. No model pack.                                                                                                                                              |
| `SMOOTH_MOTION_MOCK=1`   | Smooth motion copies the first frame of each pair. No model pack.                                                                                                                                                       |
| `MLX_MOCK=1` | The MLX engine is offered on any computer, with 32 GB of memory and 16 GB free. It still needs an engine on disk or `MLX_MOCK_RELEASE`. |

Mock mode keeps the Test button enabled without stored keys.

### Custom endpoint provider

The custom provider talks upai/1 to the ComfyUI node pack. Start the pack mock server for adapter work:

The pack repo is a sibling checkout by default; set `UPAI_PACK_ROOT` for another location.

```bash
cd "${UPAI_PACK_ROOT:-../unplatform-ai-provider-node}" && .venv/bin/python -m upai_provider.mock_server --port 8190
```

Point an endpoint at `http://127.0.0.1:8190` and press Test. `CUSTOM_ENDPOINT_MOCK=1` is the fallback: the in-process mock serves `docs/protocol/upai-1/fixtures` and needs no ComfyUI or Python.

The protocol copy at `docs/protocol/upai-1` is pinned in `SOURCE` to `unplatform-ai-provider-node` commit `c47b0b35`. Update the copy and the fixture drift test together.

No test uses a real key. The adapter suites use the mock server or the in-process fixtures.

#### Mock dev routes

Both are 404 unless `CUSTOM_ENDPOINT_MOCK=1` and only answer local requests.

- `POST /api/dev/custom-mock/reachable` sets one mock endpoint up, down or checking.
- `POST /api/dev/model-catalog-delay` delays the model catalog, in ms from 0 to 5000.

## 5. Adding a model

1. Find the provider docs and the OpenRouter model id. Check `/api/v1/videos/models` for `supported_*` fields and `pricing_skus`.
2. Same family as an existing model: add `src/core/presets/<family>/<model>.ts` with only what differs from `family.ts`. New family: add `src/core/presets/<family>/family.ts` with references, `referenceLimits` for every media kind it accepts, `errors`, `icon`.
3. Add it to `VIDEO_PRESETS` in `src/core/presets/index.ts` (the order is the picker order).
4. Write one or more bindings in priority order. The first binding whose provider is configured wins.

   ```ts
   bindings: [
     {
       provider: 'openrouter',
       modelId: 'alibaba/wan-3.0',
       pricing: {
         kind: 'perSecond',
         unit: 'usd',
         skuRules,
         tiers,
         fallback,
         minBillableSec,
         referenceVideoFactor,
       },
       transport: { image: 'base64', video: 'auto', audio: 'auto' },
     },
   ]
   ```

5. `skuRules` is ordered. Each rule has `when` conditions (`hasVideoInput`, `audio`, `hasTier`) and a `key` where `{resolution}` and `{tier}` are replaced. The first matching rule wins. `tiers` maps a resolution to its SKU suffix, for example `1080p` to `_1080p`. `fallback` needs a rate for every key the rules can produce.
6. Put a source link in a comment next to every limit, and in the commit message.
7. `pnpm vitest run tests/presets-contract.test.ts`. It checks defaults, duration options, sizes, pricing keys, reference limits and the error table.
8. After adding or changing a preset, run `LIVE_CATALOG=1 corepack pnpm vitest run tests/catalog-live.test.ts`. A red weekly run means the presets drifted from the live OpenRouter catalog.
9. One real-key run with a prompt, then one with each reference kind. Record anything learned (for example `promptOptional`, the billing floor) in the preset with the date.
   Never branch on a preset id outside `src/core/presets`. Add a preset field instead.

### Image models

1. Read the OpenRouter image model page and live `/api/v1/images/models` data. Check the supported parameters and the resolution or quality SKUs.
2. Same family as an existing model: add `src/core/presets/image/<family>/<model>.ts` with only what differs from `family.ts`. New family: add `src/core/presets/image/<family>/family.ts` with shared controls, reference limits, errors and icon.
3. Add the preset to `IMAGE_PRESETS` in `src/core/presets/image/index.ts` (the order is the picker order).
4. Put the source and date next to every price and every limit.
5. Run `pnpm vitest run tests/image-presets.test.ts tests/presets-contract.test.ts`.
6. Add the model to the README model list. `tests/docs.test.ts` checks every preset family appears there.

Image bounds: `IMAGE_COUNT_MAX` caps images in one request, `IMAGE_SUBMIT_PARALLEL` caps parallel submit calls, and image jobs use `IMAGE_MAX_ACTIVE`. Video jobs use `MAX_ACTIVE_JOBS`, so the two kinds never share a cap.

### Built-in tool models

The tools use pinned ONNX packs from Hugging Face. They are not in the installer. The first use downloads a pack to `$STORAGE_ROOT/models/<id>/<revision>/`, default `~/.unplatform-ai/models`. The manifest is `src/core/models/builtin-models.ts`.

Download sizes use one formatter, `formatBytes`, with binary units: 1 MB = 1024 × 1024 bytes, so a MiB is labeled MB. Download progress counts the compressed `archiveBytes` only and never adds the extracted folder.

`pnpm models:verify-release` reads the published `models-v1` asset list and exits 1 when a pinned `archiveBytes` or `archiveSha256` does not match. It checks the MLX engine of `src/core/mlx/engine-release.json` against its own release the same way, and fails while `archiveUrl` is null. It is read only and runs in the release build.

The `gfpgan-1-4` weights carry the GFPGAN Apache-2.0 terms and the NVIDIA StyleGAN2 source-code terms, which are non-commercial. `resolved` in `sources.json` is set by `node scripts/models/resolve-sources.mjs`, never by the packer.

To run a tool with real weights:

1. Start `pnpm dev`.
2. Open an image and press the Tools pill on the stage.
3. Pick Upscale, Remove background or Magic mask. The download dialog shows the size and the license link. Start it and wait for `installed`.
4. Run the tool again.

Without a pack, set `UPSCALE_MOCK=1`, `MATTING_MOCK=1` or `SEGMENT_MOCK=1` and the tool returns a local stand-in. The mask editor works with `SEGMENT_MOCK`.

To record a model file:

1. Download the file from the Hub URL that names the commit, for example `https://huggingface.co/<repo>/resolve/<revision>/<path>`.
2. `shasum -a 256 <file>` and `wc -c <file>`.
3. Add the file to `BUILTIN_MODELS` with `url`, `revision`, `sha256` and `bytes`. Put the source link and the date next to the values.
4. Run `pnpm vitest run tests/models-store.test.ts tests/models-download.test.ts`.

### Engine smoke run

`pnpm engines:smoke` loads every installed built-in model through the engine function its tool runner calls and runs the fixtures in `tests/fixtures/engines`: `photo.jpg` (1360x768, one face, some noise), `gray.jpg` and `clip.mp4` (2 s, 24 fps, one hard cut). For each model it records the first and warm time, peak RSS, output size and one sanity check. Upscale checks the exact 2x or 4x size, matting checks the alpha has both 0 and 255 regions, segment checks the mask IoU against the SAM 2 fixture mask, clean up checks the pixels outside the mask, restore faces checks the face region changed and nothing else did, colorize checks saturation rose, denoise checks the noise std dropped, depth checks the bottom center is brighter than the top (DA3 orientation), blur checks the far region is softer than the near one, and RIFE checks the frame count and that the cut repeats instead of blending.

ffmpeg comes from `UNPLATFORM_FFMPEG`, then `FFMPEG_PATH`, then the app sidecar at `src-tauri/binaries/unplatform-ai-ffmpeg-<triple>`. It never falls back to the host ffmpeg, and the run stops with the build command when the chosen binary is not executable. Outputs go to `UNPLATFORM_ENGINES_OUT`, default `$TMPDIR/unplatform-engines-smoke/`. The summary prints the base main RSS, the peak main and child RSS, and the main and child RSS after every model unloads. The code fails when the main process stays above the fixed 432 MB limit after the unloads.

Every built-in model is reported. One that is not installed shows `model_missing` instead of being skipped, and only a missing `--only=<id>` target counts as a failure. `UNPLATFORM_MODELS_DIR` points the run at another models root, so a reduced set (u2net and sam2-tiny only) still lists the rest as `model_missing`. The exit code is 1 when any check fails. `--slim` runs the smallest model in each role plus the drain and memory checks, and CI runs that mode on ubuntu, where a row without an installed model is `model_missing`.

### Engine bench run

`pnpm engines:bench` times the ONNX sessions the tool runners use. It reads installed models only and skips one that is not installed. `--model <id>` and `--config <name>` are repeatable, `--inferences <n>` sets the timed runs after the first (default 10), and `--json <path>` writes the table. Configs are `cpu-1`, `cpu-half`, `cpu-all`, `coreml` and `coreml-mlprogram`. The CoreML configs run only where onnxruntime reports the coreml backend.

Run one per-model group at a time so peak memory stays flat:

- matting: `u2net`, `isnet-general-use`, `birefnet-lite`
- upscale: `realesr-x4v3`, `realesr-anime6b`, `upscale-quality`
- segment: `sam2-tiny`, `sam2-base`
- restore: `gfpgan-1-4`, `nafnet-sidd`, `ddcolor-tiny`
- clean up: `migan-512`, `lama-fp32`
- depth: `depth-anything-3-small`
- interpolate: `rife-4`
- face detect: `yunet`

The bench feeds pictures, so it does not cover `wav2arkit`.

For example the matting group:

```bash
pnpm engines:bench --model u2net --model isnet-general-use --model birefnet-lite \
  --config cpu-half --config coreml --config coreml-mlprogram --json "$TMPDIR/matting.json"
```

`createMs` is the session open, `firstMs` the first run and `meanMs` the mean of the timed runs. A model that fails prints its error in the row, so one bad config does not stop the group.

The CoreML configs use the app cache, `$STORAGE_ROOT/.cache/coreml/mlprogram`, default `~/.unplatform-ai/.cache/coreml/mlprogram`. The bench resolves the cache the same way the app does, so a host bench warms the store the next app run reads. onnxruntime writes a scratch `.mlmodel` under `TMPDIR` before it saves there, so `TMPDIR` must be writable.

#### ddcolor CoreML cache check

`ddcolor-tiny` stays on cpu because the compiled model was not reused across engine processes. Check it on the host with two separate processes:

```bash
pnpm engines:bench --model ddcolor-tiny --config coreml-mlprogram --inferences 1 --json "$TMPDIR/ddcolor-cold.json"
pnpm engines:bench --model ddcolor-tiny --config coreml-mlprogram --inferences 1 --json "$TMPDIR/ddcolor-warm.json"
```

Compare `createMs` in the two files. The second process should report a small `createMs` because it loads the compiled model from the app cache. A second full build means the cache is not reused across processes, so the model keeps `provider: 'cpu'`.

### Packaging model archives

`node scripts/models/package-models.mjs --self-test` checks the deterministic packer. `--list` shows the source table. A maintainer run downloads each resolved model and license under `UPAI_MODELS_DIR`, writes one `<id>-<rev>.tar.zst` per model plus `manifest.json`, and with the default `--upload` creates or fills the draft `models-v1` release. See [scripts/models/README.md](../scripts/models/README.md) for the flags.

`models-v1` is published. New files may be added to it, because the app checks every archive by its own URL, size and sha256. Never replace or delete a file there, and never turn the release back into a draft: its files stop being public and every model download fails. The packer refuses a published tag, so add a new archive by hand:

```bash
node scripts/models/package-models.mjs --only <id> --no-upload
gh release upload models-v1 <archive> --repo jefoce/unplatform-ai
```

Then add the row to the live notes with `gh release edit models-v1 --notes-file <file>`. Start from the current notes. `--update-notes` lists only the models of this branch's `sources.json`, so it drops rows that another branch has added.

The `upscale-quality` and `depth-anything-3-small` sources are pinned in `sources.json` and stay unresolved until `node scripts/models/resolve-sources.mjs` runs:

- `upscale-quality`: `darktable-org/upscale-realplksr-onnx`, `onnx/model_x4.onnx`. The repo also has `onnx/model_x2.onnx`, not used because the runner does 4x then downscales. The 4096 MB floor is an estimate.
- `depth-anything-3-small`: `onnx-community/depth-anything-v3-small`, `onnx/model.onnx` and `onnx/model.onnx_data`. The `.onnx_data` is external weight data and must ship next to the `.onnx`. The archive holds the ONNX and its `.onnx_data` only, and preprocessing comes from the built-in model row. The 2048 MB floor is an estimate until measured.
- `depth-anything-3-small` depth mode: expected metric depth, inverted so 1 is nearest. Unverified, confirm against the repo card at packaging time.
- Depth Anything V3 Small is the only depth model. Blur background is disabled until its pack is installed, and there is no V2 fallback.

Rejected candidates:

- `SpatialHub/depth-anything-3-onnx`: CC-BY-NC-4.0, non-commercial.
- `AXERA-TECH/Depth-Anything-3`: base NPU export.
- `gggliuye`: base model with a fixed 504 input.
- `en970`: fp16 only.
- `Jens-Duttke`, `TillBeemelmanns`, `zerochocobo`, `yuvraj108c`, `jlampel`: large or unknown license.

## 6. Adding a video provider

1. Add the id to `VIDEO_PROVIDER_IDS` in `src/core/providers/types.ts`.
2. Add one descriptor in `src/core/providers`, then list it in `VIDEO_PROVIDERS` in `src/core/providers/registry.ts`. The descriptor holds the label, secret fields, required secrets, links and HTTP rule table.
3. Add one adapter under `src/server/providers/<id>` with a factory that returns `VideoProvider` from `src/server/providers/types.ts`. Implement submit, poll, content, account, pricing, model list and connection test.
4. Classify every failure as `ProviderError` with a `ProviderErrorKind`. Jobs branch only on `kind`, never on HTTP status or provider name.
5. Register the factory in `FACTORIES` in `src/server/providers/registry.ts`.
6. The contract is `VideoProvider`. Add one mapping case per kind to `tests/provider-error-mapping.test.ts` and the catalog states to `tests/model-catalog.test.ts`.
7. Mock mode returns the mock adapter from the registry. Records keep the real provider id.

## 7. Adding object storage

1. Add the id to `STORAGE_PROVIDER_IDS` in `src/core/providers/types.ts`.
2. Add one descriptor in `src/core/providers`, then list it in `STORAGE_PROVIDERS` in `src/core/providers/registry.ts`.
3. Add a config function that returns `S3StoreConfig` from secrets: `endpoint`, `region`, `bucket`, `accessKeyId`, `secretAccessKey`. Return null when one is missing.
4. Select it in `src/server/storage/registry.ts` with `createS3Store(config)`. A store that is not S3 implements `ObjectStore` directly.
5. Add the secret names to `SecretName` so Settings renders the descriptor fields.
6. Test the store through `tests/remote-inputs.test.ts` and the mock store.

### Storage, downloads and thumbnails

- The R2 cap counts the listed `refs/` objects when the store can list, else the tracked upload sizes. The sweep removes unused keys after `REMOTE_UNUSED_DAYS` and untracked objects older than `REMOTE_LINK_TTL_SEC`.
- The cap check and the put run under one `remoteCap` lock.
- Videos live in `$STORAGE_ROOT/videos`. Boot moves a legacy `downloads` folder there once, by rename or by a verified copy, and `downloads/...` refs keep resolving through the legacy folder.
- Downloads call the authenticated content endpoint with `record.job.id`, then fall back to `job.urls` when that call fails.
- A failed download can be retried from the record while the provider copy is valid, through `POST /api/generations/{id}/download`. It never submits again.
- `RetryImage` retries a thumb twice, then shows the placeholder for its kind.
- The thumbs route answers `private, no-cache` with a strong ETag and 304 on a matching `If-None-Match`.
- Deletes go through `removeOwnedFile`, which refuses anything outside `STORAGE_ROOT` or with a foreign basename.

## 8. Environment variables

| Variable                    | Purpose                                                                                                                                |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `OPENROUTER_API_KEY`        | Required for real generation. Dev and browser server only.                                                                             |
| `OPENROUTER_MANAGEMENT_KEY` | Optional, adds balance to the credits pill. Dev and browser server only.                                                               |
| `OPENROUTER_MOCK`           | `1` turns on the mock provider                                                                                                         |
| `CUSTOM_ENDPOINT_MOCK`      | `1` turns on the in-process custom endpoint mock and skips the custom endpoint upload network                                          |
| `EDIT_UNCHECKED` | `1` lists the video Edit models nobody has run with a real key yet. The mock provider always lists them. |
| `DEMO_FIXTURES`             | Path to the demo fixtures JSON. Sets demo mode and seeds records, folders and the ComfyUI row from it.                                 |
| `STORAGE_ROOT`              | Data folder, default `~/.unplatform-ai`                                                                                                |
| `R2_ACCOUNT_ID`             | Cloudflare account ID. Dev and browser server only.                                                                                    |
| `R2_ACCESS_KEY_ID`          | R2 token access key. Dev and browser server only.                                                                                      |
| `R2_SECRET_ACCESS_KEY`      | R2 token secret. Dev and browser server only.                                                                                          |
| `R2_BUCKET`                 | Bucket name. Dev and browser server only.                                                                                              |
| `CUSTOM_ENDPOINT_TOKENS`    | Custom endpoint auth tokens, stored as JSON                                                                                            |
| `HUGGINGFACE_TOKEN`         | Optional read token for models behind terms on Hugging Face                                                                            |
| `CIVITAI_TOKEN`             | Optional API key for LoRAs whose author asks you to sign in to Civitai                                                                 |
| `HUGGINGFACE_SIGN_IN`       | Written by "Connect" for Hugging Face. Never set it by hand                                                                                |
| `CIVITAI_SIGN_IN`           | Written by "Connect" for Civitai. Never set it by hand                                                                                     |
| `REMOTE_MOCK`               | Local R2 mock, `1` or `fail`                                                                                                           |
| `REMOTE_MOCK_MBPS`          | Mock upload speed                                                                                                                      |
| `UPSCALE_MOCK`              | `1` runs the upscaler with a sharp resize instead of the model pack                                                                    |
| `MATTING_MOCK`              | `1` runs background removal with a deterministic mask instead of the model pack                                                        |
| `VIDEO_TOOL_MOCK`           | `1` copies video frames without a model, so the encode path can be tested                                                              |
| `SEGMENT_MOCK`              | `1` runs click segmentation with a deterministic circle instead of the model pack                                                      |
| `CLEAN_UP_MOCK`             | `1` runs clean up with a deterministic eraser instead of the model pack                                                                |
| `BLUR_MOCK`                 | `1` blurs the background with a box blur instead of the depth model                                                                    |
| `RESTORE_MOCK`              | `1` runs Restore with stub engines instead of the model pack                                                                           |
| `SMOOTH_MOTION_MOCK`        | `1` copies the first frame of each pair instead of running RIFE                                                                        |
| `MLX_MOCK` | `1` offers the MLX engine on any computer and fixes its memory figures |
| `MLX_MOCK_RELEASE` | JSON with `archiveUrl`, `archiveBytes` and `archiveSha256` of a stand-in engine, read only with `MLX_MOCK=1` |
| `APP_TOKEN`                 | Session token override for dev and smoke runs. Unset reuses `$STORAGE_ROOT/browser-session` (or mints it) and prints the session URL.  |
| `DEMO_SESSION_TOKEN`        | Fixed session token for demo runs. Unset falls back to `APP_TOKEN` and the browser session file.                                       |
| `APP_TOKEN_FILE`            | 0600 JSON file the desktop shell writes with the token, parent secret and boot nonce. The server reads it once, then deletes it.       |
| `APP_TEST_ANSWERS`          | Test build only: JSON file with the next file dialog answer, `{"paths": [...]}` or `{"cancel": true}`. The shell deletes it after one use. |
| `UPAI_DESKTOP`              | `1` forces desktop mode. The shell normally marks desktop mode with `APP_TOKEN_FILE`. Desktop mode never prints a browser session URL. |
| `PARENT_PID`                | Tauri process id, set by Tauri. The server exits when it disappears.                                                                   |
| `PORT`, `HOSTNAME`          | Server bind address                                                                                                                    |
| `UPAI_SECRETS_BACKEND`      | `file` forces the file backend, for debugging keychain issues                                                                          |
| `USERNAME`                  | Windows account name used to restrict and verify the secrets file ACL                                                                  |
| `UPAI_UPDATE_ENDPOINT`      | Updater manifest URL, for packaged rc tests                                                                                            |
| `LIVE_CATALOG`              | `1` runs the live OpenRouter catalog test                                                                                              |
| `MEASURE_FACETS`            | `1` runs the 4000-record history facets measurement                                                                                    |
| `SAVED_CATALOG_DIR`         | Folder the saved-catalog test reads OpenRouter fixture JSON from, default `tests/fixtures/openrouter/catalog`. Read in `tests/catalog-saved.test.ts`. |
| `COLORIZE_PROOF_DIR`        | Output folder for the colorize reference proof images, default `$TMPDIR/colorize-proof`. Read in `tests/tools/colorize-reference.mjs`. |
| `E2E_CAN_CHOOSE_FILES`      | `1` or `0` forces the file chooser capability under `E2E=1`, unset keeps the `$STORAGE_ROOT/e2e-choose.txt` stub behavior                 |
| `E2E_MODEL_DOWNLOAD`        | Model download mock mode under `E2E=1`: `success` completes without network, `fail` rejects the download                              |
| `E2E_MOCK_IMAGE_FIXTURE`    | Path to a real image the mock image provider serves under `E2E=1` instead of a solid color                                             |
| `E2E_MOCK_KEYCHAIN`         | E2E keychain bridge scenario: `has-access`, `no-keys`, `needs-access`, `restore`, `denied` or `no-secure-store`                          |
| `E2E_MOCK_OS`               | E2E keychain OS override: `macos`, `windows` or `linux`. Also drives the server's Linux no-store fallback under `E2E=1`                |
| `E2E_SLOW_MEDIA_MS`         | Holds `/api/media` responses for the thumb-first paint e2e check                                                                       |
| `E2E_MASK_SHOT`             | `1` writes the mask editor screenshots during the mask-mode e2e run                                                                    |
| `E2E_PERF_BUSY_MS`          | Busy loop per sampler tick in every perf case, to prove the main-thread p95 check catches a regression, default unset                  |
| `E2E_PRICE_DISCOUNT`        | Mock live discount, `0.4` renders a struck list price on the video panel price e2e, default unset                                      |
| `E2E`                       | `1` uses the file chooser stub at `$STORAGE_ROOT/e2e-choose.txt` during e2e runs                                                       |
| `E2E_FAST`                  | `1` uses the fast timings. The harness sets it by default, and they apply only with `OPENROUTER_MOCK` and `E2E`                        |
| `E2E_LOCK_DIR`              | Shared lock directory for `scripts/e2e-serial.mjs` so runs serialize across worktrees, default `$TMPDIR`                               |
| `E2E_CHANGED_BASE`          | Base ref for `--changed`. Overrides the merge base of `HEAD` and `origin/releases`                                                     |
| `E2E_MEMORY`                | `1` samples `vm_stat` during `pnpm e2e` and prints the peak over the baseline                                                          |
| `E2E_RSS_TRACE`             | `1` samples the app server and engine child RSS every second during each e2e case and prints the peak                                  |
| `E2E_REAL_UPSCALE`          | `1` runs the real-engine upscale e2e case instead of the mock, used by `pnpm e2e:real-upscale`                                         |
| `E2E_REAL_FACES`            | `1` runs the real Faces e2e case on a fixture face photo instead of the mock                                                           |
| `E2E_REAL_PERF`             | `1` alias of `E2E_REAL_FACES` for the frame-measurement run                                                                            |
| `E2E_ENGINE_THREADS`        | `half` lifts the four-thread engine cap to half the logical CPUs, `cap` keeps four. Perf runs only.                                    |
| `E2E_SHARDS`                | File groups per e2e width, default `3`. Each shard runs its own server and page in parallel, `1` disables sharding                     |
| `E2E_SHARD_CONCURRENCY`     | Max concurrent shard tasks in attached mode (`E2E_CDP_PORT`), default unset runs all at once. CI uses separate runners                 |
| `E2E_SHOT_PREFIX`           | File name prefix for the e2e case screenshots, default `glass-shots`                                                                 |
| `E2E_PLAN`                  | `1` prints the shard plan without running the cases (used with `--list`)                                                               |
| `E2E_RESET_TIMING`          | `1` prints the time each case spends in the page reset                                                                                 |
| `E2E_CPU_THROTTLE`          | CPU throttling rate for every e2e case through CDP, default `1`, `4` mimics a slow CI machine                                          |
| `E2E_EDIT_DELAY_MS`         | Delays `GET /api/edits` by N ms at e2e server boot, to reproduce one race                                                              |
| `E2E_BLUR_PREVIEW_DELAY_MS` | Delays `POST /api/tools/blur-preview` by N ms at e2e server boot, to reproduce the version-switch race                                 |
| `GITHUB_STEP_SUMMARY`       | GitHub Actions summary file. When set, the perf e2e appends its metric table here                                                      |
| `TMPDIR`                    | Temp root for scratch files, including the `pnpm engines:smoke` output                                                                 |
| `UNPLATFORM_ENGINE_DEVICE`  | Device setting the server passes to the engine child, JSON like `{"device":"coreml"}`                                                  |
| `UNPLATFORM_ORT_MODULE`     | Overlay `onnxruntime-node` module entry the engine child loads for the CUDA provider                                                        |
| `UNPLATFORM_ENGINES_OUT`    | Output directory for `pnpm engines:smoke`, default `$TMPDIR/unplatform-engines-smoke`                                                  |
| `UNPLATFORM_MODELS_DIR`     | Models root for `pnpm engines:smoke`, used to run against a reduced set                                                                |
| `UNPLATFORM_FFMPEG`         | ffmpeg binary for `pnpm engines:smoke`, preferred over `FFMPEG_PATH`                                                                   |
| `WRITE_IMAGE_PRICE_FIXTURE` | `1` rewrites the image price fixture during the drift test                                                                             |
| `FFMPEG_PATH`               | ffmpeg binary for the dev server, smoke runs and sandbox test runs                                                                     |
| `XDG_CACHE_HOME`            | Cache root override used by build and test helpers to locate cached tool builds, including built ffmpeg for HEIC tests.                 |
| `SMOKE_APP`                 | Built app the smoke test extracts, default the newest `src-tauri/target/{release,cargo/release}/bundle/macos` app                      |
| `SMOKE_STAGED`              | `1` smokes the staged tree from `pnpm desktop:prepare` instead of the bundled app                                                      |
| `UNPLATFORM_SMOKE_FOLDER`   | Folder the smoke server returns from `chooseFolder`, consumed once like a native pick                                                  |
| `APP_ORIGIN`                | Origin used by mock remote links                                                                                                       |
| `SCENE_SWEEP` | `1` also checks every pair of ready 3D poses for limbs that pass through each other |

Env values override stored keys and are read-only in Settings.

The e2e keychain bridge mock also reads `E2E_MOCK_SECRETS` (a JSON object of initial keys) in `tests/e2e/lib/server.mjs`.

## 9. Tests

Suite layout: `tests/*.test.{ts,tsx}`. Most tests cover `src/core` pure logic, route helpers, repos, locks and secrets with fake backends in the Node environment. Component tests opt in per file with `// @vitest-environment jsdom` and Testing Library.

Run one file:

```bash
pnpm vitest run tests/presets.test.ts
```

Watch mode:

```bash
pnpm vitest
```

`tests/docs.test.ts` checks the README status table, the architecture models and bounds tables, every guide image on disk, both guides linked from the README and from the app, the R2 guide numbers, the app strings quoted in the guides, the trademark disclaimer, and that relative doc links exist. `tests/docs-images.test.ts` keeps the R2 guide images in reading order. `tests/provider-links.test.ts` checks every provider link against the opener allowlist in `src-tauri/capabilities/default.json`.

In the opencode sandbox the `ffmpeg-static` postinstall download is blocked, so media tests need a system binary: `FFMPEG_PATH=/opt/homebrew/bin/ffmpeg pnpm vitest run`. If the `prettier` bin cannot spawn, run it through node: `node node_modules/prettier/bin/prettier.cjs --check .`.

`pnpm e2e` runs `scripts/e2e-serial.mjs`, the only sharded e2e entry point. The wrapper holds the single cross-worktree lock (`E2E_LOCK_DIR`, default `$TMPDIR`), refreshes it while the child runs, and passes every argument except `--memory` to `tests/e2e/run.mjs`. It adds `--skip-perf`, so the default run never starts the perf cases. `pnpm e2e:perf` runs `tests/e2e/run.mjs --suite=perf` with only the `perf/*` and `cpu/idle` cases at their widths. A direct `run.mjs` process takes the same shared lock itself unless `scripts/e2e-serial.mjs` already holds it, so two runs never dispose each other's attached page context. `--memory` or `E2E_MEMORY=1` samples `vm_stat` every 2 s for 10 s before the child for the baseline, then every 2 s during the run, and prints `MEM baseline`, `MEM peak` and `MEM peak-baseline` in MiB.

`tests/e2e/run.mjs` builds once, then runs every selected width at once. `E2E_SHARDS` sets the file groups per width, default `3`, and `1` disables sharding. Each shard starts its own server and page. The shard plan reads the committed `tests/e2e/timings.json` baseline, then overlays `tests/e2e/.timings.json`, which is git-ignored and rewritten on every run with the last per-case duration. `pnpm e2e:timings` refreshes the baseline from the local file and drops rows whose case no longer exists.

`--case=a,b,c` filters cases by any comma-separated substring. `--repeat=N` runs every selected case N times in one launch. `--part=i/n` keeps the files assigned to one part of a balanced split, using the same timings baseline as shards; solo tracing cases always run in the first part.

`E2E_FAST` is `1` in the harness by default. The server fast timings apply only when `E2E`, `E2E_FAST` and `OPENROUTER_MOCK` are all `1`. The client fast timings need both `NEXT_PUBLIC_E2E_FAST=1` and `NEXT_PUBLIC_E2E_BUILD=1` inlined, so a stray flag in a release build does nothing. `scripts/prepare-desktop.mjs` refuses a release build with any e2e or `_MOCK` env set, and fails when the fast marker leaks into `.next/static` or `.next/server`. An e2e build writes `.next/e2e-fast.json`, and `E2E_SKIP_BUILD=1` fails when that record is missing or its `E2E_FAST` differs from the run.

Each case file exports `widths`, default `[1440]`. Only cases that check layout or pixels add `2560`; see [e2e-widths.md](e2e-widths.md) for the files kept at 1440. `--width` picks the widths to run, `--list` prints the selected cases with their widths and globs without running them, and `--changed` keeps only the case files whose globs match the paths in `git diff --name-only <ref>`, plus a case file whose own path changed. The base resolves in order: `E2E_CHANGED_BASE`, then `git merge-base HEAD origin/releases`, then `HEAD~1`. `--changed=<ref>` uses that ref, and a run that matches no case files prints a warning and exits 0. CI runs four parts per width at 1440 and three per width at 2560, each with `E2E_SHARDS: 3`, so three shards start per part.

`tests/e2e/cases/landmarks.mjs` pins the box of each `data-landmark` element. After an intentional toolbar change, record the fixture again at every width: `E2E_RECORD=1 E2E_CDP_PORT=9222 node scripts/e2e-serial.mjs --case=landmarks --width=1280,1440,1728,2560`. Commit the updated `tests/fixtures/landmarks.json`.

### Tests and CI

| Suite                    | Command                                                                                                                                      | Where it runs                                                                                                                                                                                                                                                                                          |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Unit and component       | `pnpm test`                                                                                                                                  | CI `checks.yml` on macOS and Windows                                                                                                                                                                                                                                                                   |
| Slim engine smoke        | `pnpm engines:smoke --slim`                                                                                                                  | CI `checks.yml` macOS job                                                                                                                                                                                                                                                                              |
| End-to-end flows         | `pnpm e2e`                                                                                                                                   | CI `e2e-parts` job, 4 parts for 1440 and 3 for 2560, three shards each, built once by `e2e-build`. The stable `e2e` check fails when any part fails. The perf cases run in the separate `perf` job.                                                                                                  |
| Windows e2e              | `node tests/e2e/run.mjs --case=image-first`                                                                                                  | CI `e2e-windows` job, image-first only                                                                                                                                                                                                                                                                 |
| Desktop bundle and smoke | `pnpm desktop:build`, `pnpm smoke`                                                                                                           | CI `checks.yml` macOS job                                                                                                                                                                                                                                                                              |
| Full engine smoke        | `pnpm engines:smoke`                                                                                                                         | Local only. Loads every built-in model and peaks near 12 GB, so CI runs `--slim`.                                                                                                                                                                                                                      |
| Perf cases               | `pnpm e2e:perf`, `pnpm perf:idle`, `pnpm perf:mask-drag`, `E2E_CDP_PORT=9222 node tests/e2e/run.mjs --case=perf/history-scroll --width=1440` | Local and the CI `perf` job. Each case measures the display vsync, blocks any long task over 50 ms and its own main-thread p95 (idle and history 6 ms, tool-run 26 ms), and blocks drops locally while reporting them in CI. `E2E_PERF_BUSY_MS=40` spins every case and proves the p95 check goes red. |
| Real model e2e           | `pnpm e2e:real-upscale`, `E2E_REAL_FACES=1 pnpm e2e`                                                                                         | Local only. Need the downloaded models and a real accelerator.                                                                                                                                                                                                                                         |
| Engine bench             | `pnpm engines:bench`                                                                                                                         | Local only. Emits timing numbers, not a pass or fail gate.                                                                                                                                                                                                                                             |
| Full e2e on Windows      | `pnpm e2e`                                                                                                                                   | Local only. The Windows CI job runs only the image-first case.                                                                                                                                                                                                                                         |

The CI `perf` job is report-only: its step has `continue-on-error: true`, and `tests/e2e/perf-limits.mjs` ships an empty `CI_LIMITS`. CI leaves `E2E_CPU_THROTTLE` unset, so the runner is the slow machine. To make the job blocking, run it three times, read the numbers from the uploaded `e2e-perf` artifacts, fill `CI_LIMITS.mainThreadP95` and `CI_LIMITS.scriptMsPerS`, then remove `continue-on-error`. A failed case prints the top long tasks with their JS frame and step mark, or the top script functions for an idle script failure, and writes the trace under `$E2E_TMPDIR/e2e-traces`, which uploads with the artifact.

The pack fixtures come from the `PACK_REF` pin in `checks.yml`, which must be a pushed commit: verify with `git branch -r --contains <sha>` in the pack repo.

## 10. Lint and dead code

`pnpm lint` runs ESLint. `pnpm knip` reports unused files, exports and dependencies, and is part of the gate and CI.

`.github/workflows/ci.yml` runs on pushes to `releases` and on pull requests. Version branches run CI through their open pull request, so a branch with an open pull request does not run twice. Concurrency group `ci-<ref>` cancels a superseded run. It calls `.github/workflows/checks.yml` (typecheck, lint, deps, format, knip, notices, test, build) and runs a `workflows` job that lints the pipeline itself. `.github/workflows/audit.yml` runs `pnpm audit --prod --audit-level high` and `cargo audit` on a weekly schedule and on pull requests that touch `package.json`, `pnpm-lock.yaml`, `src-tauri/Cargo.toml` or `src-tauri/Cargo.lock`, where they block. `.github/workflows/codeql.yml` runs CodeQL on pushes and pull requests to `releases` and weekly, and `.github/codeql/codeql-config.yml` skips the e2e test code. CodeQL default setup must stay off in the repository settings. The checks, Windows and release build jobs check out full history with tags, so the tests can read commits since the previous release tag. Tag pushes go to the release workflow, which runs the same checks once for `v*-rc.*`.

The `checks`, `rust` and `windows` jobs run `cargo fetch --locked` before `pnpm notices`, because the license document reads the registry sources of all three release targets. `rust` and `windows` also run `pnpm notices` before `cargo test`. The `desktop` job fetches the cargo sources before `desktop:prepare` and smokes the staged tree with `SMOKE_STAGED=1`.

The `workflows` job runs actionlint through its pinned Docker image, shellcheck over `.github/scripts/*.sh`, `scripts/ffmpeg/*.sh`, `scripts/node/*.sh` and `scripts/generate-header.sh`, and zizmor 1.31.1 at `--min-severity medium --min-confidence high`. actionlint also shellchecks every `run:` block. `.github/workflows/catalog-drift.yml` runs the live catalog test weekly.

`checks / e2e-build` builds the app once and uploads `.next/standalone`, `.next/static` and `.next/e2e-fast.json` as the `e2e-build` artifact. `checks / e2e-parts` runs four parts at 1440 and three at 2560 named `e2e (<width> part <part>/<parts>)`, with `fail-fast: false`, a 35-minute timeout and `E2E_SHARDS: 3`; each part downloads the build, passes `--width` and `--part=i/n` to `tests/e2e/run.mjs` and points `E2E_TMPDIR` at its own directory. On failure a part uploads its temp dir and log as `e2e-<width>-p<part>`. The final `e2e` job depends on both and fails when the build or any part did not succeed, so the required check keeps one stable name. `e2e-parts` and `e2e-windows` install Chrome for Testing 157.0.8103.78 through `browser-actions/setup-chrome` (pinned by commit SHA, with system dependencies installed on Linux) and assert the major through `E2E_CHROME_MAJOR`. The Linux jobs also turn off the AppArmor restriction on unprivileged user namespaces, because the pinned Chrome has no AppArmor profile and Ubuntu 24.04 blocks its sandbox otherwise. `e2e-windows` runs the single image-first case on `windows-2025`, with a 15-minute timeout.

Dependabot opens one grouped monthly pull request for npm, cargo and GitHub Actions against `releases`, with `open-pull-requests-limit: 1` and the `dependencies` label. Semver-major updates are ignored. `pr-version` never merges those pull requests: it passes, adds the `apply-on-next` label, and keeps one reminder comment that says to apply the updates on the next version branch. Branch protection can optionally require the `apply-on-next` check so an unlabeled Dependabot pull request cannot merge. The notices check, e2e and audit skip a Dependabot pull request into `releases`. CodeQL default setup runs weekly on actions, JavaScript/TypeScript and Rust.

## 11. Code shape rules

- Keep files near 200 lines or less. Split by component or job, not by squeezed formatting.
- One exported component per file. The file name matches the main export. Private subcomponents stay in the same file only when they exist for one caller.
- Components take one `props` object: `function Row(props: RowProps)`, then `const { record } = props` on the first line.
- Functions and hooks with three or more inputs take one `params` object. Two or fewer may stay positional.
- Named exports. A default export only where Next requires it (`page.tsx`, `layout.tsx`).
- Import direction: `core` imports nothing from `server`, `features` or `lib`. Only `lib/platform/desktop.ts` imports `@tauri-apps/*`.
- One type per API shape lives in `src/core`. Data from outside is parsed with zod, and types come from `z.infer`.
- Never branch on a preset id, slug or family outside `src/core/presets`. Add a preset field instead.
- No focus rings. Keyboard focus uses the `:focus-visible` hover UI, never `focus-visible:ring-*`.
- Mock first: `OPENROUTER_MOCK=1` for generation work, `REMOTE_MOCK=1` for storage work.

## 12. Viewers

- `MediaStage` (`src/ui/MediaStage.tsx`) draws one media area with a blurred thumb or a hashed gradient backdrop, optional arrow nav and a `toolbar` slot that appears on hover.
- `useChainKeys` (`src/lib/use-chain-keys.ts`) maps left and right arrows to previous and next. `lib/dialog-keys.ts` lets a key act only inside the topmost `[role="dialog"]` or `[role="alertdialog"]`, and ignores inputs, textareas, selects, editors, sliders and the alt, ctrl and meta modifiers.
- The history details viewer keeps its record in `features/history/list/history-viewer-store.ts` (`selectedId`, `open`, `close`, `navigate`, not persisted). `closeViewers()` closes the preview and that viewer.
- `ZoomLayer` (`src/ui/ZoomLayer.tsx`) adds wheel, pinch and key zoom to images only. Its scale, offset and fit math lives in `zoom-math.ts`.
- A video player loads its first frame after a half second stay (`AUTOPLAY_DELAY_MS`) and shows its poster until the user plays. Only a user play action starts playback.

## 13. Picker

- `features/media-picker/picker/store.ts` holds one request: kinds, optional extensions and one of two modes. `toggle` takes `useSelectedIds`, `useUploadsById`, `canAdd` and `onToggle` from the opener, reads selection from the generator and stays open. `pick` takes only `onPick` and closes after the pick.
- No local selection and no Add button. A file click runs the opener's action.
- Reference limits come from `features/generator/reference-rules.ts` (`referenceRoom` and `referenceBlockReason`).
- Folder files link on click and match an attached upload by its `target` through `core/folder-match.ts`. Desktop paths and connected-folder picks link by path, browser uploads and pathless pastes copy bytes, and the link fallback still copies when symlink and hard link both fail.
- `DockedPanel` docks the picker beside the generator anchor at 900 px and up, and shows a centered modal below that.

## 14. Desktop build

`pnpm desktop:build` builds the installers for the current platform only: dmg on macOS, NSIS on Windows, AppImage/deb/rpm on Linux.

On Linux the AppImage needs FUSE 2. Ubuntu 22.04 or Debian 12: `sudo apt install libfuse2`. Ubuntu 24.04 or newer: `sudo apt install libfuse2t64`. Install exactly that package, not `fuse`, which replaces `fuse3`. Without FUSE, run `./unplatform-ai-*-linux-x64.AppImage --appimage-extract-and-run`.

`pnpm desktop:build` holds `.desktop-build.lock` (pid and start time) for the whole build. Never run `pnpm build`, `next build`, `next dev` or `tauri build` while that pid is alive, because two builds corrupt `.next`. Do not delete a live lock. `next.config.ts` refuses to build while the pid is alive, and the desktop build removes a lock whose pid is gone, so a dead pid is stale and safe to drop.

Next 16.4.6 leaves `.next/server/chunks/**` out of route traces (Next issue #95816). `next.config.ts` lists them again with `outputFileTracingIncludes` `'/*': ['.next/server/chunks/**']`, and `prepare-desktop.mjs` fails when a route references a chunk the standalone output lacks. Remove both when Next copies the chunks itself.

`pnpm desktop:prepare` runs a Next build, then `scripts/prepare-desktop.mjs`:

1. Copies `.next/standalone` and `.next/static` into `src-tauri/resources/server`, skipping env files, docs, sources, tests and build caches.
2. Removes traced ffmpeg binaries. Desktop uses the separate ffmpeg sidecar.
3. Prunes the staged server in groups and prints the size of each: source maps, type declarations, docs (license and notice files stay), `test`, `tests`, `__tests__`, `docs`, `examples` and benchmark folders, build traces (`.nft.json`, `.DS_Store`, `.tsbuildinfo`), native packages for other platforms, and the unused Next `@vercel/og`, edge runtime, MSW, comment-json, tar and experimental runtime files. The smoke run proves the remaining chunks load. Root images, lockfiles, configs and CI/IDE entries are deleted too. Only `package.json`, `server.js`, `.next`, `node_modules`, `public` and license notices stay at the root. `next.config.ts` also excludes the same paths from tracing, so they never reach `.next/standalone`.
4. Uses `NODE_BINARY` or the custom small-ICU cache first, otherwise downloads official Node 24.22.1 and verifies `SHASUMS256-v24.22.1.txt`.
5. Copies a custom ffmpeg build and stages it with the Rust target triple. `FFMPEG_BINARY` wins, then the cache path `~/.cache/unplatform-ai-build/ffmpeg/<version>-<profile>/<triple>/ffmpeg-<triple>`, read from `scripts/ffmpeg/versions.env` and `FFMPEG_PROFILE` (default `minimal`). The `ffmpeg-static` fallback needs `ALLOW_NONFREE_FFMPEG=1`, CI requires `FFMPEG_BINARY`. Custom builds run `scripts/ffmpeg/verify.sh`.
6. Reads `ffmpeg -buildconf`, prints the chosen path, size and license flags, and fails on `--enable-nonfree`. Custom builds are GPL only, so releases use them.
7. Copies each native platform package (`@img/sharp-*`, `@napi-rs/keyring-*`) whole into the staged tree so Windows libvips DLLs stay beside `sharp.node`, on macOS, ad-hoc signs every Mach-O under the staged server with `codesign --force --sign -`, then runs every `serverExternalPackages` entry and the native package checks from the staged tree.
8. Packs the staged tree as `src-tauri/resources/server-archive/server.tar.zst` with zstd level 19 and writes `server.build-id` from `.next/BUILD_ID`. The app bundle carries those two files instead of `Resources/server/`. On macOS the archive is extracted again in a temp folder and `codesign -v` checks every `.node` and `.dylib`.
9. Prints staged sizes, the archive size and the bytes pruned.
10. Release builds use `[profile.release]` in `src-tauri/Cargo.toml`: `codegen-units = 1`, `lto = true`, `opt-level = "s"` and `strip = true`. Panic unwinding stays on so the hook keeps writing to `desktop.log`.

`pnpm notices` regenerates `THIRD_PARTY_NOTICES.md` from `pnpm licenses list --prod --json` and the installed sharp-libvips bundle. It also writes `THIRD_PARTY_LICENSES.txt` and its deterministic gzip `THIRD_PARTY_LICENSES.txt.gz` (level 9, zero modification time): every license text once, followed by the npm production packages and the Rust crates that ship in the three release targets. Cargo comes from `cargo tree -e normal,no-proc-macro` per target, read from the registry sources, so dev, build and proc-macro crates stay out. A package that ships no license file uses the SPDX License List text and is marked. It then copies the notices, the archive, `LICENSE` and the original `licenses/` texts into `src-tauri/resources`. `prepare-desktop.mjs` copies `licenses/` again. `desktop:prepare` runs both. `pnpm notices --check` fails when a section is stale, a shipped package has no text, or the archive does not decompress to the fresh text. It also requires a zero mtime in the gzip header.

`pnpm smoke` runs `scripts/smoke-server.mjs` against the built app by default: it finds the newest `src-tauri/target/{release,cargo/release}/bundle/macos` app or `SMOKE_APP`, extracts `Contents/Resources/server.tar.zst`, checks `server.build-id` against the extracted `.next/BUILD_ID`, then checks that every route chunk reference exists. It starts the sidecar with a temp `STORAGE_ROOT`, opens a session, answers the @@upai-secrets bridge in memory (no file-backend override on macOS or Windows), links a fixture image, submits a Wan 3.0 frames job in mock mode, fetches the video and thumb, then shuts down and checks `server.lock` is gone. `SMOKE_STAGED=1` smokes the staged tree instead, after `pnpm desktop:prepare`. Pass `--target <triple>` to test another staged platform. The file backend itself is Linux only.

Sidecars: `unplatform-ai-server-<target-triple>` is the Node runtime, `ffmpeg-<target-triple>` is ffmpeg. Every platform lists both in `bundle.externalBin` from `tauri.conf.json`, so Tauri copies them beside the app binary and ad-hoc signs them on macOS. The shell injects `PORT`, `HOSTNAME=127.0.0.1`, `APP_TOKEN_FILE`, `PARENT_PID` and `FFMPEG_PATH`, always spawns the `unplatform-ai-server` sidecar and points `FFMPEG_PATH` at the bundled ffmpeg.

Desktop does not run the server from the app bundle. On first launch it streams `Contents/Resources/server.tar.zst` into `~/.unplatform-ai/runtime/<app version>` under a hidden `.staging-<pid>` folder, then renames it into place. The archive paths are checked (no absolute paths, no `..`, no symlink that leaves the target) and the staging folder is removed when extraction fails. A `.upai-build` stamp holds the `Contents/Resources/server.build-id` value, the server build id alone. Later launches reuse the copy only when the stamp matches, so a same-version rebuild restages it. The stamp is written last, so an interrupted extraction never counts as done. The sidecar runs with that folder as its cwd, so Next writes `.next/cache` there and the bundle resources stay untouched. The ad-hoc signature seal stays valid after running and quitting, and the native files keep their Mach-O signature through tar and extraction. A version bump uses its own folder and removes older runtime folders after readiness.

The bundle sets `LSUIElement` so the sidecar gets no Dock tile. Next sets `process.title`, which makes LaunchServices re-register the Node child under the app bundle id, agent bundles default to `UIElement`. `main.rs` restores `Regular` for the shell, so only one Dock entry remains.

That policy flip can leave WebKit treating the webview as inactive, which on macOS 14+ throttles rendering to a few fps. Every window is built with `BackgroundThrottlingPolicy::Disabled` and the app activates on launch, so the UI stays at full frame rate while another app is frontmost.

WKWebView still caps page rendering near 60 fps on ProMotion. After the window is built, `server/boot.rs` calls `fps::disable_60fps_cap` through `with_webview` and turns off the private `PreferPageRenderingUpdatesNear60FPSEnabled` feature in `WKPreferences`, which allows up to 120 fps. The call is wrapped in `catch_unwind` and writes `120 Hz page rendering ...` to `desktop.log`. Every private selector is checked first, so a missing one leaves rendering at 60 fps instead of crashing.

The private API is direct-distribution only. It is not App Store safe.

### Test build

`pnpm desktop:test-build` builds `Unplatform AI Test.app` with the `e2e` Cargo feature and the `e2e` profile into `target/e2e`, so the size, smoke and release scripts never pick it up. It differs from the release app in these points:

- `tauri-plugin-wdio-webdriver` opens a WebDriver port on 127.0.0.1 (`TAURI_WEBDRIVER_PORT`). Whoever reaches it controls the window, so it must never ship. `tests/ci-scripts.test.ts` checks that no release path sets the feature.
- `src-tauri/src/dialogs.rs` takes the answer of the next file dialog from the JSON file in `APP_TEST_ANSWERS`: `{"paths": ["/a.png"]}` or `{"cancel": true}`. The file is removed, so it counts once.
- The sidecar inherits the environment, so mock switches work.
- It has the bundle id `com.jefoce.unplatform-ai.test` and stays in the background without a Dock icon.
- The WebDriver plugin replaces the webview's UI delegate, so an HTML file input opens no native panel.

`.opencode/app-test.json` describes the app for the opencode tool `app_test`, which starts it in a sandbox with an empty home folder and mocks on.

Entitlements in `src-tauri/Entitlements.plist`:

| Entitlement                        | Why                                                      |
| ---------------------------------- | -------------------------------------------------------- |
| `allow-jit`                        | JavaScriptCore needs JIT for the webview                 |
| `allow-unsigned-executable-memory` | JIT code pages on hardened runtime                       |
| `disable-library-validation`       | Loads the staged server and native modules signed ad hoc |

Signing is ad hoc (`signingIdentity: "-"`). Rebuilds count as a new program to macOS, so Keychain prompts can return.

`scripts/size-baseline.json` holds the current measured sizes on macOS arm64. `pnpm size:report` prints the current numbers for a local build. The Node sidecar is the amaro-off small-ICU 24.22.1 build (`icu_small true`, `node_use_amaro false`). `pnpm desktop:build` converts the DMG to ULMO and packs `.app.tar.gz` with `gzip -9` before the size report; the release workflow re-signs the archive when a signing key is set.

Extracting the archive with `tar --zstd` into fresh temp dirs took 0.28 s, 0.27 s and 0.26 s (warm cache). This is an extraction proxy, not a full first-launch measurement.

`pnpm size:report` prints the size of each bundled part, the server archive, the extracted runtime, the app total, the install total (`appTotal + runtimeTotal`), the DMG and the updater archive, and fails when the install total passes the baseline by more than 5 percent. `scripts/size-baseline.json` holds the committed baseline, and `pnpm size:baseline` regenerates it. The release build uploads the report as an artifact. The 0.4.0 budget is macOS-only and is computed from `installTotal`.

In 0.4.0 the postbuild compression and the size report run on macOS only. On Windows and Linux `pnpm desktop:build` skips both steps and exits 0.

Build per architecture. arm64 builds on Apple Silicon. x64 needs an Intel Mac, or an x64 Node and matching native modules.

## 15. Own ffmpeg build

- `pnpm ffmpeg:build` builds the redistributable ffmpeg for this machine into `~/.cache/unplatform-ai-build/ffmpeg/<version>-<profile>/<triple>/`. `pnpm desktop:build` picks it up from there.
- ffmpeg 9.0.2 with the `minimal` profile lands in `~/.cache/unplatform-ai-build/ffmpeg/9.0.2-minimal/<triple>/ffmpeg-<triple>`. The minimal build has x264, AAC, PNG, MJPEG, WebP, ProRes, DNxHD, MPEG-4, AV1 and the filters the app uses, and no nonfree components.
- Versions and SHA-256 sums: `scripts/ffmpeg/versions.env`. Flags: `scripts/ffmpeg/profile-*.txt`. Any change under `scripts/ffmpeg/` changes the GHCR key, so CI rebuilds and pushes that sidecar unless the key already exists.
- Source archives come from the GHCR package `ghcr.io/jefoce/unplatform-ai-sources` (tag `ffmpeg-<version>-x264-<first8>-zlib-<version>`), warmed by the Linux CI job. ffmpeg.org, the x264 GitLab archive and zlib (fossils, then the GitHub mirror) are fallbacks. The pinned SHA-256 stays the authority.
- `FFMPEG_PROFILE=minimal` is the default. Build it with `bash scripts/ffmpeg/build-unix.sh --profile minimal`; `FFMPEG_PROFILE=full` selects the large profile.
- `FFMPEG_BINARY=<path>` uses a specific binary. CI always sets it.
- `scripts/ffmpeg/verify.sh <binary>` checks the license flags, the codecs, the filters and every command the app runs, using `tests/fixtures/media/`. On macOS it also reads `LC_BUILD_VERSION` and fails when `minos` is greater than 13.0. macOS arm64 needs Xcode >= 16.1.
- Windows cross-builds on Linux with `bash scripts/ffmpeg/build-windows.sh` and mingw-w64. Add `--prepare-only` on macOS or Linux to download, verify and unpack the three archives without cross-compiling.
- `ALLOW_NONFREE_FFMPEG=1` falls back to `ffmpeg-static` for local builds only. The result is not redistributable. CI refuses it.
- `pnpm dev` uses `ffmpeg-static` from `node_modules`. `FFMPEG_PATH` overrides it.
- Pass `--sources <dir>` to copy the three verified source archives out for release assets. The script also writes `buildconf.txt` next to the binary. Windows cross builds run the exe under Wine to write the real `buildconf.txt`, if Wine is missing locally the file is skipped with a warning.

Measured on macOS arm64: minimal 9.4 MiB, full 22.1 MiB, `ffmpeg-static` fallback 43.5 MiB.

## 16. Own Node build

`pnpm node:build` runs `scripts/node/build-unix.sh` and builds Node 24.22.1 with `small-icu`, no npm, no corepack and no Amaro. The result lands in `~/.cache/unplatform-ai-build/node/24.22.1-small-icu/<triple>/unplatform-ai-server-<triple>`, and `prepare-desktop.mjs` uses it when present. Source is the official `.tar.xz`, checked against `NODE_SHA256` in `scripts/node/versions.env`. The build enables LTO and `-Os`; on macOS arm64 that drops the binary from 65.0 MiB to 54.7 MiB, and `--without-amaro` brings it to 53,493,448 bytes (51.0 MiB), 53,511,584 bytes after ad-hoc signing, with startup moving from a 415 ms median to 437 ms (5.3 percent).

CI uses GHCR tags keyed by the scripts/node hash, target triple and runner image: a hit is pulled and verified, a miss is built and pushed. `actions/cache` only warms the build work dir.

The Windows build unpacks and compiles in a short work dir (`D:\nb`, or `C:\nb` without a `D:` drive) because MSBuild FileTracker rejects paths over 260 characters. Override it with `NODE_BUILD_WORK`, keeping the path at 10 characters or fewer. The download archive and the final binary stay in the normal cache.

`pwsh ./scripts/node/build-windows.ps1 -PrepareOnly` downloads, verifies and unpacks the tarball without compiling, on Windows or another host. Other hosts use `/tmp/nb` as the work dir unless `NODE_BUILD_WORK` overrides it.

For size experiments, `NODE_CONFIGURE_EXTRA` adds space-separated flags to `./configure`. Every token must start with `--` and appear in `./configure --help`, otherwise the build stops before compiling. `NODE_OUTPUT_SUFFIX` appends to the cache folder and binary name, so `-z7` lands in `24.22.1-small-icu-z7/unplatform-ai-server-<triple>-z7`. `verify.sh` still runs its full checks on the result.

The build keeps `node:inspector`: Next 16 requires it at startup, so `--without-inspector` is rejected. `--without-sqlite` only links together with `--without-inspector`, which is rejected anyway. `--v8-lite-mode` is smaller but rejected: `/api/generations` mean latency rose 21.5 and 29.6 percent over two 50-request runs, above the 15 percent limit.

The macOS build needs Xcode >= 16.1 (Apple LLVM >= 17) per Node's `BUILDING.md`. `CFLAGS`, `CXXFLAGS` and `LDFLAGS` add `-mmacosx-version-min=13.0` because `common.gypi` hardcodes 13.5 and the user flags must win.

`bash scripts/node/verify.sh <binary>` checks the version, small ICU, `Intl.DateTimeFormat`, the linked libraries and, on macOS, the `LC_BUILD_VERSION` `minos`, which must be 13.0. Add `--smoke` to run `desktop:prepare` and `pnpm smoke` against it.

Without a cached build, `prepare-desktop.mjs` downloads official Node 24.22.1, verifies `SHASUMS256-v24.22.1.txt` and prints a warning. CI requires `NODE_BINARY` unless `ALLOW_OFFICIAL_NODE=1`. CI caches the built binary by `hashFiles('scripts/node/**')`.

Measured on 2026-11-01, macOS arm64: amaro-off small-ICU binary 51.0 MiB (53,511,584 bytes) after ad-hoc signing, against 116.9 MiB for official Node 24.22.1.

The first build compiles Node from source and is slow. Later runs reuse the cached binary.

### Local builds on a RAM disk

`UPAI_BUILD_WORK_DIR` moves extraction, object files and links off the SSD. Both build scripts use `$UPAI_BUILD_WORK_DIR/<tool>/<version>-<flags>/`, and only the stripped binary and its license or buildconf land in `~/.cache/unplatform-ai-build/`. Source archives stay in the SSD cache.

```bash
UPAI_BUILD_WORK_DIR=/Volumes/ram/upai-build CARGO_TARGET_DIR=/Volumes/ram/upai-build/cargo pnpm desktop:build
```

The script creates the folder when it is missing. The Node work tree needs 25 GiB (measured on macOS arm64), ffmpeg needs 186 MiB. An unwritable or too small directory stops the build after printing its free space and the expected need. The work subfolder is deleted after the binary is copied, and `--keep-work` keeps it. Without the variable the scripts keep their old layout and CI uses the runner disk.

A RAM disk loses its contents on reboot by design. Re-create the volume and run the command again after a restart.

## 17. Debugging

### Stale builds

Before reporting a UI bug or checking a UI change:

```bash
rm -rf .next
pnpm dev
```

For the desktop app also clear the old bundle before `pnpm desktop:build`:

```bash
rm -rf src-tauri/target/*/release/bundle
```

If `bundle_dmg.sh` was interrupted, delete the leftover `rw.*.dmg` next to the bundle.

| Task                                  | How                                                                           |
| ------------------------------------- | ----------------------------------------------------------------------------- |
| Server log                            | `~/.unplatform-ai/logs/server.log`, rotated at 5 MB into `.log.1` to `.log.3` |
| Health                                | `curl http://127.0.0.1:47821/api/health` shows app, pid, desktop and ready    |
| Run the packaged server by hand       | See below                                                                     |
| Open a desktop session                | Open `http://127.0.0.1:47821/session#t=test`                                  |
| Kill a stuck sidecar                  | Quit the app, then `pkill -f unplatform-ai-server`                            |
| Reset the instance lock               | Quit every instance, then delete `~/.unplatform-ai/server.lock`               |
| Force the file keychain backend       | Start the server with `UPAI_SECRETS_BACKEND=file`                             |
| Linux UI looks transparent or ghosted | WebKitGTK blur, see the `data-os` rule in `globals.css`                       |
| Port                                  | `desktop.json`, default 47821. A busy port falls back to a free one.          |

Run the packaged server without Tauri:

```bash
cd src-tauri/resources/server
PORT=47821 HOSTNAME=127.0.0.1 APP_TOKEN=test \
  ../../binaries/unplatform-ai-server-<target-triple> server.js
```

Then open `http://127.0.0.1:47821/session#t=test`.

## 18. Release checklist

Before tagging a release, run `pnpm e2e:real-upscale` on a host with the upscale models installed. It runs the real engine instead of the mock and fails when the 2x run takes longer than the recorded budget.

`.github/workflows/release.yml` runs on pushes to `releases`, on `v*-rc.*` tags and on manual `workflow_dispatch` with a `tag` input. A `draft` job creates one draft release before any build. The `ffmpeg` and `node` jobs pull their sidecar from GHCR or build and push it. A `checks` job calls `checks.yml` once in parallel with the sidecar jobs. Build jobs install the dependencies, fetch the cargo sources, generate the notices, download artifacts (or a reused run), verify sidecars, run `cargo test`, stage the server, build installers, smoke the built app on macOS and the staged tree on Windows and Linux, rename them `unplatform-ai-<version>-<platform>-<arch><suffix>` and upload them by release id. The checksums job reads ffmpeg sources from GHCR first and from the run artifact second, then uploads `SHA256SUMS.txt` and the archives by release id. On a push to `releases`, the `tag` job creates and pushes `vX.Y.Z` only after every job passed. Every oras push carries `org.opencontainers.image.source` linking the package to this repo.

### Job graph

```text
version -> draft
        -> ffmpeg
        -> node
checks (parallel, checks.yml)
version + draft + ffmpeg + node + checks -> build
build -> checksums
      -> updater-manifest
checksums + updater-manifest -> tag (releases push only)
```

`ffmpeg` and `node` skip when `reuse_sidecars_run_id` or `SIDECARS_RUN_ID` is set. `build` runs only when `checks` passed. It keeps `pnpm test` on each runner because the tests cover Windows paths and secrets backends, and drops the other checks.

### Build installers

"Build installers" runs the repo's pinned `@tauri-apps/cli` through `pnpm tauri build --target <target> --config src-tauri/tauri.release.conf.json`. No third-party action runs the build, so the signing key only reaches the CLI we ship.

`UPAI_PREPARED=1` short-circuits `prepare-desktop.mjs`, which already ran in "Stage server". `notices` runs on its own before the sidecar staging, then `pnpm desktop:prepare` runs it again with `next build`. `tauri.release.conf.json` turns on `createUpdaterArtifacts` and clears `beforeBuildCommand`, so neither runs again inside `tauri build`. Local `pnpm desktop:build` keeps the full `beforeBuildCommand` and stays on the default config.

After the installers are built, macOS smokes the app under `src-tauri/target/<target>/release/bundle/macos` through `SMOKE_APP`, and Windows and Linux smoke the staged tree from "Stage server" with `SMOKE_STAGED=1`.

The ffmpeg job runs "Plan ffmpeg build" (`ffmpeg-plan.sh`) after the GHCR restore and the Linux sources pull. It writes `build` and `out`:

| Restored sidecar | Linux sources | `build` | `out`            |
| ---------------- | ------------- | ------- | ---------------- |
| no               | any           | `true`  | `ffmpeg-out`     |
| yes              | no            | `true`  | `ffmpeg-rebuild` |
| yes              | yes           | `false` | `ffmpeg-out`     |

A sources-only rebuild writes to `ffmpeg-rebuild`, never over the verified binary and manifest restored from GHCR. "macOS toolchain", "Cache ffmpeg downloads and build", "Linux packages", "Windows buildconf tool" and "Build ffmpeg" run only when `build` is `true`.

### Caches and timeouts

The ffmpeg cache (`~/.cache/unplatform-ai-build/ffmpeg`) restores only when the job builds. The Node cache (`.../node`) restores only on a GHCR miss. The build job's `~/.cache/unplatform-ai-build` cache restores only when no Node artifact exists (`needs.node.result == 'skipped'` and no reuse run), because only then does `prepare-desktop.mjs` download official Node. A GHCR hit skips every cache download. Every job that generates or checks notices restores `rust-cache`, which caches `~/.cargo/registry` keyed on `src-tauri/Cargo.lock`, then runs `cargo fetch --locked` before `pnpm notices`. The `checks` job carries the Rust toolchain for that fetch.

The build job has a 120-minute timeout, sized for a cold `rust-cache` on Windows: `pnpm install`, `cargo fetch`, `pnpm notices`, the tests, `cargo test`, `desktop:prepare`, the smoke test and a release build with `lto = true` and `codegen-units = 1`.

### Composite actions

| Action                            | Inputs                                                                   | Does                                                                                               |
| --------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| `.github/actions/setup-pnpm`      | `install` (`true`, `prod`, `false`)                                      | pnpm, Node 24 with the pnpm cache, then a frozen install                                           |
| `.github/actions/sidecar-restore` | `name`, `target`, `runner`, `profile`, `force`, `token`                  | setup-oras, GHCR login, key, guarded pull, manifest check, `<name>-out`. Outputs `key` and `found` |
| `.github/actions/sidecar-publish` | `name`, `target`, `version`, `profile`, `key`, `force`, `token`, `files` | manifest, guarded push, tar, artifact upload                                                       |

Composite actions cannot read secrets, so the token is an input. The build step stays in the job because ffmpeg, Node Unix and Node Windows differ.

### Workflow scripts

Each script takes arguments and runs with `set -euo pipefail`. Expressions reach it through `env:`.

| Script                     | Arguments                                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------------------- |
| `checksums.sh`             | `build <target> <dist>` or `merge <dist> <sources>`                                               |
| `ffmpeg-plan.sh`           | none (`RESTORE_FOUND`, `SOURCES_FOUND`, `TARGET` in the environment)                              |
| `ffmpeg-sources-tag.sh`    | none                                                                                              |
| `ghcr-pull.sh`             | `<ref> <dir> <required-file>...`                                                                  |
| `ghcr-push.sh`             | `<ref> <dir> <file>...` (`FORCE` in the environment)                                              |
| `release-draft.sh`         | `TAG` and `PRERELEASE` in the environment                                                         |
| `release-version.sh`       | `TAG_INPUT` (leading `v` optional, the `tag` output always has it) and the `GITHUB_*` environment |
| `rename-installers.sh`     | `<bundle> <version> <target> <dist>`                                                              |
| `sidecar-binary.sh`        | `<name> <target> [exe]`                                                                           |
| `sidecar-key.sh`           | `<name> <target> <runner> [profile]`                                                              |
| `sidecar-manifest.mjs`     | `write <binary> <out> <name> <target> <version> [profile]` or `verify <binary> <manifest>`        |
| `sources-manifest.mjs`     | `<dir> <tag>`                                                                                     |
| `stage-sidecar.sh`         | `<name> <target> <artifact-dir> <out-dir>`                                                        |
| `target-runners.sh`        | `<target>`                                                                                        |
| `updater-manifest.mjs`     | `--version --tag --repo --changelog --pub-date --signatures --out`                                |
| `upload-release-assets.sh` | `<release-id> <file>...`                                                                          |

`tests/ci-scripts.test.ts` covers the rename, version, sources tag and ffmpeg plan scripts, plus the GHCR pull flattening, with a fake `oras`. The ffmpeg and Node builds under `scripts/ffmpeg` and `scripts/node` do not change. Any byte there changes a GHCR key.

`ghcr-pull.sh` prints a bare `true` or `false` on stdout, and diagnostics go to stderr. Callers capture it with `found=$(...)` and write `found=$found` to `GITHUB_OUTPUT`, so a hit is never written as `found=found=true`.

### Sidecar artifacts (GHCR)

Release builds pull prebuilt sidecars from the public packages `ghcr.io/jefoce/unplatform-ai-sidecars` and `ghcr.io/jefoce/unplatform-ai-sources` before compiling. Sidecar tags look like `<name>-<target>-<hash16>`, where the hash covers every file under `scripts/<name>` (sorted relative path plus sha256), the target triple, the runner image and the ffmpeg profile (`minimal`, empty for Node). `.github/scripts/sidecar-key.sh <name> <target> <runner> [profile]` prints the key. Sources use `ffmpeg-<FFMPEG_VERSION>-x264-<first8>-zlib-<ZLIB_VERSION>`. Actions cache is ref-scoped and only warms build work dirs.

On a miss the job builds the sidecar, runs its `verify.sh`, writes `manifest.json` next to the binary and pushes the binary, `buildconf.txt` (ffmpeg only) and the manifest. Tags are never overwritten unless `workflow_dispatch` passes `force_rebuild_sidecars: true`.

Seed the packages from an older run with the `SIDECARS_RUN_ID` repository variable or the `reuse_sidecars_run_id` input. The build job verifies the downloaded sidecars and pushes only the tags GHCR is missing, so existing tags stay intact. Clear the variable after seeding.

The GHCR owner comes from `github.repository_owner`, never a fixed name. The first release in a new repository must start with `SIDECARS_RUN_ID` and `reuse_sidecars_run_id` empty. A tag missing from this repository's package namespace pulls as a miss, so the job builds the sidecar instead of reusing an artifact from another repository. Use `force_rebuild_sidecars: true` only when an existing tag in this repository must be replaced.

A push to `releases` runs the same workflow and creates `vX.Y.Z` after all jobs pass.

For the 0.4.0 repository move, publish in this order: old tags (not `v0.4.0`), old releases, then the `releases` branch. A push to `releases` starts the 0.4.0 release, so it comes last.

1. Branch `X.Y.Z` from `releases`, bump `package.json`, `src-tauri/Cargo.toml` and `Cargo.lock`, and open `## X.Y.Z - unreleased` in `CHANGELOG.md`. Apply open Dependabot updates on the new version branch. Replace `unreleased` with the date in the last commit before the PR.
2. Run `pnpm typecheck && pnpm lint && pnpm deps && pnpm format:check && pnpm knip && pnpm test && pnpm build`, then `pnpm desktop:build` and `pnpm smoke`.
3. Manual rc runs: `workflow_dispatch` with `tag: X.Y.Z-rc.N`. The leading `v` is optional, the output tag always has it. Use `reuse_sidecars_run_id` or `force_rebuild_sidecars` only when needed.
4. Install the draft assets on real machines: mock run, real cheap-model run, history, Settings Test, no secrets in logs. On macOS also check the required `xattr -dr com.apple.quarantine` install step on the downloaded dmg. Then the update test: install the previous rc, start it with `UPAI_UPDATE_ENDPOINT` pointing at the new rc's `latest.json`, press **Install and restart**. Check the macOS keychain prompt once, run `xattr -l` on the installed app and find no quarantine line, check the Windows relaunch and the AppImage replace.
5. Open the pull request titled `X.Y.Z`, `pr-version` checks version, title, Cargo, lock and CHANGELOG.
6. Squash merge into `releases`. The workflow runs and creates `vX.Y.Z` only after every job passes.
7. Before publishing the draft, check the release has three `.sig` files (macOS `.app.tar.gz`, Windows `-setup.exe`, Linux `.AppImage`), the `.app.tar.gz` and `latest.json`. Publishing ships `latest.json` to every installed 0.3.2+ app, 0.4.0 included. Apps on 0.2.0 to 0.3.1 need the 0.3.2 bridge first. Keep the ffmpeg source archives attached (GPL).

Version branches start at `0.5.0`: branch `0.5.0` from `releases` after 0.4.0 is published, never from the local `0.4.0` branch.

Prebuilt ffmpeg and Node sidecars and the ffmpeg source archives are public on GHCR:
[unplatform-ai-sidecars](https://github.com/users/jefoce/packages/container/package/unplatform-ai-sidecars),
[unplatform-ai-sources](https://github.com/users/jefoce/packages/container/package/unplatform-ai-sources).

### Updates

Release builds pass `--config src-tauri/tauri.release.conf.json`, which turns on `createUpdaterArtifacts` and clears `beforeBuildCommand`. Only `.github/workflows/release.yml` passes it. `ci.yml` and local builds keep `createUpdaterArtifacts: false` and need no key. The build job reads `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` from repository secrets and uploads one `.sig` per installer. The `updater-manifest` job then writes `latest.json` from those signatures and the notes for the version in `CHANGELOG.md`.

Test the update path against an rc manifest by setting `UPAI_UPDATE_ENDPOINT` before launch, for example `https://github.com/jefoce/unplatform-ai/releases/download/v0.4.0-rc.1/latest.json`, then run the packaged app.

A local test against `http://127.0.0.1` needs `dangerousInsecureTransportProtocol` passed inline with `--config`, for example `pnpm desktop:build -- --config '{"plugins":{"updater":{"dangerousInsecureTransportProtocol":true}}}'`. Never commit the flag to `tauri.conf.json` or `tauri.release.conf.json`.

To roll back a bad release, edit it and mark it as a pre-release, or delete it. GitHub then marks the previous release as Latest, whose `latest.json` offers nothing newer. Apps already on the bad version need a fixed patch release.

## 19. Later: Developer ID and notarization

Not done yet. Until a Developer ID exists, `xattr -dr com.apple.quarantine "/Applications/Unplatform AI.app"` is a required install step, documented in the README, not an optional fix for a damaged app. It only clears the local quarantine flag for the downloaded copy. It does not change the signature, and it does not replace notarization.

When an Apple Developer ID is available:

1. Replace the ad-hoc identity with the Developer ID Application certificate. The `xattr` step leaves the install instructions at that point.
2. Sign the app, the staged Node sidecar and ffmpeg with hardened runtime and the existing entitlements.
3. Submit with `xcrun notarytool submit` and wait for acceptance.
4. Staple with `xcrun stapler staple`.
5. Re-test Keychain prompts. A stable signature should stop them returning after updates.

## 20. Demo mode

Demo mode replays a recording. The server reads `DEMO_FIXTURES`, validates it at boot, and serves the files it names. No provider key is read, no keychain call runs, and no request leaves the machine.

```bash
STORAGE_ROOT=<demo>/fixtures/storage \
DEMO_FIXTURES=<demo>/fixtures/fixtures.json \
OPENROUTER_MOCK=1 CUSTOM_ENDPOINT_MOCK=1 \
UPSCALE_MOCK=1 MATTING_MOCK=1 SEGMENT_MOCK=1 SMOOTH_MOTION_MOCK=1 VIDEO_TOOL_MOCK=1 \
FFMPEG_PATH=<VideoGen>/src-tauri/binaries/unplatform-ai-ffmpeg-aarch64-apple-darwin \
pnpm dev
```

`DEMO_FIXTURES` is the only demo switch. `isDemoMode()` is true when it names a file that parses with the schema, and false on the desktop sidecar. `DEMO=1` and `NEXT_PUBLIC_DEMO` no longer exist. Without `APP_TOKEN` the server prints the session URL and uses `DEMO_SESSION_TOKEN` when set.

### The fixtures file

The schema is `src/core/schemas/demo-fixtures.ts`. Every output path is relative to `STORAGE_ROOT` and checked at boot: it must exist and must stay inside the root after resolving symlinks. A broken file fails boot and names the zod path.

```json
{
  "version": 1,
  "settings": {
    "secrets": {
      "OPENROUTER_API_KEY": "sk-or-v1-****************abcd"
    }
  },
  "generations": [
    {
      "kind": "video",
      "match": { "presetId": "minimax-h3-scale", "prompt": "A paper boat in a puddle" },
      "output": { "video": "fixtures/boat.mp4", "preview": "fixtures/boat.webp" },
      "timeline": { "pendingMs": 1200, "runningMs": 9000 }
    },
    {
      "kind": "image",
      "match": { "fixtureId": "poster-run" },
      "output": { "images": ["fixtures/poster-1.png", "fixtures/poster-2.png"] },
      "timeline": { "pendingMs": 400, "runningMs": 6000, "progressSteps": [10, 35, 70, 95] }
    }
  ],
  "tools": [
    {
      "tool": "upscale",
      "kind": "image",
      "source": { "recordId": "<record-uuid>", "versionId": "<version-uuid>" },
      "options": { "scale": 2 },
      "output": "fixtures/upscale.png",
      "runningMs": 4000
    },
    {
      "tool": "segment",
      "kind": "image",
      "source": { "recordId": "<record-uuid>" },
      "output": "fixtures/segment.png",
      "mask": "fixtures/mask.png",
      "runningMs": 0
    }
  ],
  "customEndpoint": {
    "badge": "DEMO",
    "title": "ComfyUI Demo",
    "models": [
      { "kind": "video", "presetId": "minimax-h3-scale", "title": "Minimax H3" },
      { "kind": "image", "presetId": "sdxl-image", "title": "SDXL" }
    ],
    "runs": []
  },
  "uploads": []
}
```

- `settings.secrets` holds masked placeholders for Settings. The value is stored in memory only, so the key reads as present and masked. Never put a real key here.
- `generations` matches a request by `fixtureId` or by `presetId` plus `prompt`. The prompt is compared trimmed and case-sensitive. `presetId` matches the full id or the model id after the last dot, so a custom endpoint row matches `custom.demo-comfy.minimax-h3-scale` with `minimax-h3-scale`.
- `tools` matches a tool record by tool, source (`recordId` and optional `versionId`, or `uploadId`) and the optional `options` subset. `mask` is the PNG the Segment tool returns under `SEGMENT_MOCK`.
- `customEndpoint` seeds exactly one ready ComfyUI row. `models` lists the row's models, `badge` and `title` label it. A run uses the same match shape as `generations`.
- `uploads` is optional.

An unmatched generation or tool keeps the current mock output, so a missing fixture is obvious on screen. Matched output is copied into the record, never referenced in place.

**Honesty rule:** fixtures point only at real model outputs. No color bars, no test patterns, no synthetic clips. The demo shows what the model produced.

### Data hooks

The UI exposes stable `data-demo-*` attributes. Values are ids, never positions.

| Hook                      | Value                | Where                              |
| ------------------------- | -------------------- | ---------------------------------- |
| `data-demo-model-trigger` | `video` or `image`   | both picker triggers               |
| `data-demo-model`         | the model id         | every picker row                   |
| `data-demo-workspace`     | `video` or `image`   | the tab switch buttons             |
| `data-demo-image-count`   | the current count    | the stepper                        |
| `data-demo-generate`      | `video` or `image`   | both Generate buttons              |
| `data-demo-tool`          | the tool id          | mask editor and tools menu entries |
| `data-demo-apply`         | `mask` or `clean-up` | the editors' Apply buttons         |
| `data-demo-record`        | the record id        | every history card                 |
| `data-demo-jobs`          |                      | the jobs button                    |

`tests/demo-hooks.test.tsx` checks that every hook resolves once per rendered instance.

### CSP

The dev server's content security policy allows `script-src 'unsafe-eval'` because React dev needs eval. Demo mode runs on `pnpm dev`, so that line stays. Do not loosen the CSP for a production build.

## 21. Known limits

### Video tool memory

Measured on a 10 s 1920x1080 clip at 5 fps (50 frames), main-process RSS in MB, after `gc()` at each sample. The clip lives in `$TMPDIR`. The runs share one process, so the smooth motion pre value includes the matting high-water. A fresh process starts near 125 MB.

| Run               | Pre | Peak | +5 s | +30 s |
| ----------------- | --- | ---- | ---- | ----- |
| Matting           | 125 | 568  | 547  | 547   |
| Smooth motion, 2x | 547 | 669  | 669  | 669   |

Before the release fix the peaks and post-run values were:

| Run               | Pre | Peak | +5 s | +30 s |
| ----------------- | --- | ---- | ---- | ----- |
| Matting           | 122 | 582  | 560  | 560   |
| Smooth motion, 2x | 560 | 771  | 771  | 771   |

### Repeated runs

One process, the same 5 fps clip, real engines. Matting runs five times, then smooth motion runs five times. Main RSS in MB after `gc()`.

| Run                 | Peak | After |
| ------------------- | ---- | ----- |
| Before any run      |      | 126   |
| Matting 1           | 574  | 569   |
| Matting 2           | 722  | 716   |
| Matting 3           | 783  | 766   |
| Matting 4           | 809  | 798   |
| Matting 5           | 895  | 877   |
| Smooth motion 1     | 902  | 902   |
| Smooth motion 2     | 977  | 977   |
| Smooth motion 3     | 1025 | 1025  |
| Smooth motion 4     | 1060 | 1060  |
| Smooth motion 5     | 1078 | 1078  |
| 30 s after the last |      | 1078  |

The first matting runs add 147, 50, 32 and 80 MB. Smooth motion adds 75, 48, 36 and 18 MB after the first. A longer check of ten matting runs fell from 145 MB per run to 23 MB per run, and ten mock matting runs settled near 781 MB. The rate levels off below 50 MB per run after the warmup, and the 30 s sample is flat at the last value. Live `arrayBuffers` stay at 0.3 MB, so the growth is the native decode pages, not a reachable frame buffer.

On a 30 fps 10 s clip (300 frames) a single run peaked at 707 MB for smooth motion and 795 MB for matting. The post-run and the 30 s samples stayed at those values.

The run now drops the frame store buffers, the two rgba source images, the output buffer, the RIFE reuse buffers and the ffmpeg pipes. Live `arrayBuffers` return to about 0.3 MB after the run. Main RSS still sits near the peak because the allocator keeps the freed decode pages resident. That part is not a retained reference, it is the cost of streaming every decoded frame through the main process.

The peak itself remains. Each frame crosses the Node IPC channel as a copy: `EngineProcess.postMessage` passes only the message, so the transfer list is dropped and the matting batch and the RIFE pair are serialized into the child and back. A 1080p frame is about 6.2 MB of rgb24 and 8.3 MB of rgba, so one smooth motion pair costs two input copies plus one reply copy at the same time as the decoder window.

The 0.6.1 plan moves ffmpeg decode and encode into the engine child. The child would read the source, keep the frame window and write the output itself, and the main process would hold only the model tensors and the final path. That removes the per-frame IPC copy holder and the decode pages from main RSS.

## 22. Sign-in to Hugging Face and Civitai

The Connect buttons need a public app on each site, registered once by the owner of the build. Both ids go into `MODEL_SITE_SIGN_IN` in `src/core/model-sites.ts`. They are not secret. A fork needs its own. With `null` the button says that sign-in is not set up, and tokens still work. A connected site offers no token field, because its sign-in is used first.

| Field        | Hugging Face                                      | Civitai                                                                                                       |
| ------------ | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Page         | https://huggingface.co/settings/applications/new  | https://civitai.com/user/account, card "OAuth Apps"                                                           |
| Type         | Without a client secret                           | Public                                                                                                        |
| Redirect URI | `http://localhost/callback`, any port is accepted | `http://localhost:47811/callback`, `http://localhost:47812/callback` and `http://localhost:47813/callback`    |
| Permissions  | `openid`, `profile`, `gated-repos`, `request-gated-repos`                | Profile: read. Models: read                                                                                   |

Without `request-gated-repos` ticked on the site, Connect fails with `invalid_scope`. A sign-in made before that scope was added can still download, and has to connect again before it can ask for access. The app keeps the permissions of a sign-in and offers "Connect again" when this one is missing. The `email` permission is not needed: Hugging Face shares the email with the author, and the app never sees it.

Add-ons for local video models are rows of `src/core/mlx/popular-loras.json` with a `role` (`src/core/mlx/lora-roles.ts`). They install like a LoRA, stay out of the LoRA menu, and are switched in the settings of their model. `src/core/mlx/add-ons.ts` decides which ones a run loads and how many references it takes. The engine side is `ltx_references.py`, `ltx_detail.py`, `h3_references.py` and `h3_ref_*.py` in the engine repo.

The MLX engine, with its Python code, packages and releases, is in its own repo: [unplatform-ai-mlx](https://github.com/jefoce/unplatform-ai-mlx). To move the app to a new engine, replace `src/core/mlx/engine-release.json` with the file from its release and run `pnpm vitest run tests/mlx-`. To try an engine that is not released, set `archiveUrl` to `null` there and copy the archive to `mlx-bundle.tar.gz` in the storage folder.

The e2e cases `mlx-runs` and `mlx-settings` start their own app server through `withMlx` in `tests/e2e/lib/mlx.mjs`. The queue, the worker, the memory questions and the downloads are the real ones. Only three things are replaced: Python by `mlx-fake-worker.mjs`, which speaks the same messages and draws one flat color, Hugging Face, Civitai and the engine release by a local server (`mlx-sites.mjs`), and the memory of the Mac by fixed figures. They need no model and run on Linux too. They say nothing about real speed, memory use or picture quality.

Add-ons that were tested together form a bundle in `src/core/mlx/bundles.ts`. One button under the model downloads the missing ones after the user confirms the licenses, and turns them on (`src/server/mlx/add-bundle.ts`). The bundle of MiniMax-H3 draws a clip with references in two sizes, with a motion fix. `src/core/mlx/two-sizes.ts` picks the small size and how many steps it gets, and `h3_two_sizes.py` in the engine repo draws them. The two always run together, because the fix alone made faces worse. The fix cannot be added alone, in any version, or picked as a plain LoRA. They run only at 480p, so new clips start there. At 768p two sizes left a blue glow around the person.

Models behind terms show the author's text in the app, read from the model card (`extra_gated_*`). Only the "Agree and download" button sends the request, and the app never agrees by itself. Text, choice and checkbox questions are asked in the app. Any other kind, such as a country or a birth date, sends the user to the page. The code is `src/core/mlx/repo-terms.ts` and `src/server/mlx/repo-terms.ts`. Civitai has no terms per model.
