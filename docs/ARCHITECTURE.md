# Architecture

## 1. Overview

```
Tauri window (desktop) or browser tab
              |  HTTP on 127.0.0.1
        Next.js server
   routes | jobs | repos
      |          |        |
~/.unplatform-ai  OpenRouter  R2 (optional)
```

Two run modes, one server:

| Mode    | Start                         | Session token                                       | Parent                                         |
| ------- | ----------------------------- | --------------------------------------------------- | ---------------------------------------------- |
| Browser | `pnpm dev` / `pnpm start`     | none                                                | none                                           |
| Desktop | Tauri spawns the Node sidecar | `APP_TOKEN_FILE` 0600 JSON file, deleted after boot | Tauri exits the sidecar via `PARENT_PID` watch |

Updates run in the Rust shell. It reads `latest.json` from the GitHub release over HTTPS, checks the downloaded installer against the embedded public key, and installs only a version newer than the running one.

## 2. Code map

| Path                                                                                 | Contents                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/core`                                                                           | Pure logic, no IO. Shared by client and server.                                                                                                                                                                                                 |
| `src/core/presets`                                                                   | One file per model under its family folder. `family.ts` holds what the family shares.                                                                                                                                                           |
| `src/core/providers`                                                                 | Provider descriptors for video and storage: ids, secret fields, links, HTTP rules.                                                                                                                                                              |
| `src/core/schemas`                                                                   | Zod schemas for stored JSON: records, uploads, folders.                                                                                                                                                                                         |
| `src/core/provider-errors`                                                           | Error types, app rules and HTTP codes behind one `friendlyError`. Family rules live with their preset.                                                                                                                                          |
| `src/core/types.ts`                                                                  | Shared API shapes: records, uploads, folders, pricing, secrets, capabilities.                                                                                                                                                                   |
| `src/core/catalog.ts`                                                                | Catalog entry, model status and catalog shapes shared by the client and the server.                                                                                                                                                             |
| `src/core/pricing`                                                                   | Price formulas, quote composition and SKU rules for images and videos.                                                                                                                                                                          |
| `src/core/media`                                                                     | Shared media kinds, output sizes and formatting rules.                                                                                                                                                                                          |
| `src/core/feed`                                                                      | Sorting, filtering, pagination and layout shared by the history and picker feeds.                                                                                                                                                               |
| `src/core/api`                                                                       | Request and response schemas shared by the image routes and the client.                                                                                                                                                                         |
| `src/core/protocol`                                                                  | upai/1 wire schemas, error codes and job shapes, shared by client and server.                                                                                                                                                                   |
| `src/core/comfy-convert`                                                             | Turns a saved ComfyUI workflow into a copy with UPAI nodes. No screen uses it yet. |
| `src/core/utility-types.ts`                                                          | Shared utility types `Dict` and `HasId`.                                                                                                                                                                                                        |
| `src/core/edits`                                                                     | Edit stacks, full outputs, parent and version-tree helpers.                                                                                                                                                                                     |
| `src/core/mask`                                                                      | Mask areas, frames, guide text, images, prompts, regions and transport.                                                                                                                                                                         |
| `src/core/models`                                                                    | Builtin model manifest and model constants, names, schemas and types.                                                                                                                                                                           |
| `src/core/engines`                                                                   | Engine pack manifest and device probe types shared by the settings UI and the server.                                                                                                                                                           |
| `src/core/mlx` | MLX models, sizes, settings, add-ons, bundles and the pinned engine release. |
| `src/core/settings`                                                                  | Engine device settings.                                                                                                                                                                                                                         |
| `src/core/tools`                                                                     | Tool catalog, option specs, activity rules and pipeline helpers; subfolders `mask`, `matting`, `tiling` and `upscale`.                                                                                                                          |
| `src/core/validation`                                                                | Video, image, mask, media and reference validation rules and submit errors.                                                                                                                                                                     |
| `src/server`                                                                         | IO: boot, route helpers, jobs, services, repos, providers, storage, secrets, media, config and the folders listed below.                                                                                                                        |
| `src/server/boot.ts`                                                                 | Composition root. Lock, secrets, queue wiring, poller, parent watch, ffmpeg.                                                                                                                                                                    |
| `src/server/config`                                                                  | `isMockMode`, the app-wide dev switch shared by the provider and storage registries.                                                                                                                                                            |
| `src/server/jobs`                                                                    | `submit-queue`, `run-submit`, `submit-media`, `submit-record`, `poller`, `download-queue`, `reconcile`, plus `image-submit-queue`, `image-run`, `image-calls`, `image-reconcile`, `image-outputs`, `image-record` and the tool job modules. |
| `src/server/services`                                                                | Orchestration for routes and jobs: `credits`, `connection-test`, `create-generation`, `estimate-generation`, `image-create`, `image-actions`, plus pricing, export, tool and upload helpers.                                                     |
| `src/server/services/endpoint-overview.ts`, `endpoint-save.ts`, `endpoint-tokens.ts` | Endpoint list, save, tokens and runtime counts.                                                                                                                                                                                                 |
| `src/server/services/pack-install.ts`, `pack-manager.ts`                             | Installs the node pack through ComfyUI Manager, one install per ComfyUI, and restarts only an idle ComfyUI. |
| `src/server/services/history-facets.ts`                                              | Incremental model, resolution and aspect facets over the record stores.                                                                                                                                                                         |
| `src/server/health/endpoint-health.ts`                                               | Endpoint health state, fresh checks and the per-instance run limit.                                                                                                                                                                             |
| `src/server/health`                                                                  | `health-store.ts` holds the entries, `endpoint-health.ts` changes them, `endpoint-capacity.ts` reads the job limit, `endpoint-probe.ts` calls the endpoint. `endpoint-health-report.ts`, `endpoint-instance.ts` and `instance-limiter.ts` sit beside them.                                                                                                                                      |
| `src/server/catalog`                                                                 | `model-catalog`, endpoint model cache and lists, endpoint active jobs, catalog status and tool availability.                                                                                                                                   |
| `src/server/uploads`                                                                 | `uploads`, `upload-probe`, upload cleanup, hash, in-use, source and target helpers.                                                                                                                                                             |
| `src/server/remote`                                                                  | `remote-cap`, `remote-inputs` and `remote-listing`.                                                                                                                                                                                             |
| `src/server/edits`                                                                   | `append-version`, `detach` and `record-summary` helpers for edit stacks.                                                                                                                                                                        |
| `src/server/fs`                                                                      | `browse`, `atomic-file`, `json-file`, `edit-files`, `export-files`, `media-ref`, `multipart`, `range-response`, cleanup and temp helpers.                                                                                                       |
| `src/server/mask-files.ts`                                                           | Mask PNG read, write and remove helpers at the server root.                                                                                                                                                                                     |
| `src/server/models`                                                                  | Builtin model manifest, archive, download, install, status and sweep helpers.                                                                                                                                                                   |
| `src/server/engines`                                                                 | Engine pack store, tgz extractor, download queue, CUDA probe, device benchmark and runtime overlay.                                                                                                                                            |
| `src/server/mlx` | MLX engine install, model downloads, the local upai/1 server, jobs, memory guard and worker process. |
| `src/server/connections` | Connect buttons for OpenRouter and Cloudflare R2. |
| `src/server/sign-in` | One browser sign-in with PKCE and its way back on localhost, shared by OpenRouter and the model sites. |
| `src/server/model-sites` | Sign-in to Hugging Face and Civitai for model downloads. |
| `src/server/pricing`                                                                 | Live pricing adapter registry.                                                                                                                                                                                                                  |
| `src/server/settings`                                                                | Settings store.                                                                                                                                                                                                                                 |
| `src/server/demo`                                                                    | Demo fixtures and demo path helpers.                                                                                                                                                                                                            |
| `src/server/system`                                                                  | Available memory, platform process helpers and tool priority.                                                                                                                                                                                   |
| `src/server/tools`                                                                   | Tool availability, sources, local tasks, progress throttle and engine folders `blur-background`, `clean-up`, `depth`, `mask`, `matting`, `onnx`, `restore`, `segment`, `smooth-motion`, `upscale` and `video`.                                   |
| `src/server/providers`                                                               | `VideoProvider` interface, registry, OpenRouter adapter, mock adapter, `ProviderError` kinds.                                                                                                                                                   |
| `src/server/providers/custom`                                                        | upai/1 adapter per endpoint, health probe, pinned requests and record source.                                                                                                                                                                   |
| `src/server/storage`                                                                 | `ObjectStore` interface, registry, generic S3 store, R2 config, mock store, hashing.                                                                                                                                                            |
| `src/server/repos`                                                                   | `generations`, `images`, `uploads`, `folders`, `endpoints`, `edit-stacks`, `tools`, `upload-record`, `json-dir-store`.                                                                                                                         |
| `src/server/sync`                                                                    | `withLock`, the per-key serialization primitive, `createLimiter` for per-key caps, `ttl-cache` and `race-abort`.                                                                                                                                |
| `src/server/media`                                                                   | `image-data-url`, `image-encode`, `image-files`, `to-data-url`, `preview`, `thumbs`, `compat`, `ffmpeg`, mask and cache helpers.                                                                                                                |
| `src/features`                                                                       | UI grouped by feature: `generator`, `image-generator`, `history`, `media-input`, `media-picker`, `models`, `player`, `preview`, `settings`, `shared`, `studio`, `tools`, `updates`, `viewers`, `workspace`.                                     |
| `src/features/generator`                                                             | `credits`, `frames`, `generate`, `model`, `options`, `panel`, `prompt`, `references`, `store`.                                                                                                                                                  |
| `src/features/image-generator`                                                       | `options`; root modules hold the prompt bar, mask draft, references, store and submit helpers.                                                                                                                                                  |
| `src/features/history`                                                               | `actions`, `compare`, `details`, `filters`, `list`, `selection`, `status`.                                                                                                                                                                      |
| `src/features/media-picker`                                                          | `folders`, `picker`, `references`, `tiles`, `tool-input`, `uploads`.                                                                                                                                                                             |
| `src/features/shared`                                                                | `media`, `references`, plus shared mask, tool, upload and layout helpers.                                                                                                                                                                       |
| `src/features/tools`                                                                 | `clean-up`, `mask`, `panels`, plus tool panel, run and option helpers.                                                                                                                                                                          |
| `src/ui`                                                                             | Primitives (button, modal, confirm dialog, popover, slider, tooltip, segmented control, media and zoom controls).                                                                                                                               |
| `src/ui/form`                                                                        | `Field`, `Input`, `NumberInput`, `PasswordInput`, `SearchInput`, `Switch`, `Textarea`.                                                                                                                                                           |
| `src/lib`                                                                            | Client helpers, `api/`, `feed/` and `platform/` (browser and desktop), drop router, media support.                                                                                                                                               |
| `src/lib/notify.ts`                                                                  | `toastError` and `copyText`, the only toast helpers outside `src/features`.                                                                                                                                                                     |
| `src/lib/use-*.ts`                                                                   | Shared hooks: `useBoolean`, `useAsyncAction`, `useDebouncedValue`, `useNow`, `useMediaQuery`, `usePointerBlur`.                                                                                                                                 |
| `src/lib/api`                                                                        | Client functions for every route. The only place an API URL is written.                                                                                                                                                                         |
| `src/app`                                                                            | Next routes and the page shell.                                                                                                                                                                                                                 |
| `src-tauri`                                                                          | Desktop shell, sidecar supervisor, window, settings and `updater.rs`.                                                                                                                                                                           |
| `scripts`                                                                            | `prepare-desktop.mjs`, `smoke-server.mjs`, `notices.mjs`.                                                                                                                                                                                       |
| `docs/protocol/upai-1`                                                               | Vendored upai/1 spec, schemas and fixtures, pinned in `SOURCE`.                                                                                                                                                                                 |
| `tests`                                                                              | Vitest suites.                                                                                                                                                                                                                                  |

Rules:

- `core` imports nothing from `server`, `features` or `lib`.
- Only `lib/platform/desktop.ts` imports `@tauri-apps/*`.
- One type per API shape lives in `src/core`, not next to a route or client function.
- One exported component per file. File names match the main export.
- Components take one `props` object, destructured on the first line. Functions and hooks with three or more inputs take one `params` object.

### Folder and naming convention

- Folder and file names are kebab-case, except component files match their PascalCase export.
- Each job lives in a folder named after the job with `index.ts` and helper modules beside it, for example `src/server/jobs/<name>/`.
- Avoid deep nesting: keep folders at depth 2 under an area. A folder starts with about 3 related files; split a folder with about 40 to 50 files.

### Dependency rules not in the feature table

Feature allow-lists come from `docs/feature-graph.json`, which mirrors the table in `AGENTS.md`. The remaining `.dependency-cruiser.cjs` rules:

- `no-circular`: import cycles break module init order.
- `core-is-pure`: `src/core` imports only packages and its own files.
- `server-stays-server`: the server never imports UI or client helpers.
- `client-never-imports-server`: client code reaches the server only through routes.
- `ui-is-generic`: `src/ui` and `src/lib` know nothing about features.
- `tauri-only-in-platform`: only `src/lib/platform/desktop.ts` imports `@tauri-apps/*`.
- `node-builtins-only-on-server`: client and core code run in the webview.
- `no-dev-deps-in-app`: runtime code never loads dev dependencies such as `ffmpeg-static`.
- `feature-cycles`: two features importing each other move shared parts to `core`, `lib` or `ui`.
- `features-use-studio-file-input`: one window file input, features route files through the studio shell.
- `only-app-composes-studio`: only the app shell and studio itself import the studio feature.
- `repos-are-persistence`: repos only read and write storage.
- `media-is-a-library`: media helpers serve jobs, services and providers, never the reverse.
- `adapters-stay-adapters`: provider and storage adapters never import jobs, services or repos.
- `routes-skip-adapter-internals`: routes call services, not provider or storage internals.
- `storage-skips-providers`: storage never imports providers.
- `engine-modules-standalone`: engine `.mjs` files ship alone and import only packages, builtins or peers.
- `sync-is-a-primitive`: `sync` and `fs` import only each other, `paths`, `global-state` and `errors`.
- `repos-and-fs-bottom`: repos and fs import only repos, fs, sync and the root leaves `errors`, `global-state`, `mask-files`, `paths` and `tool-log`.
- `providers-no-upward`: providers never import tools, jobs or services.
- `jobs-no-services`: jobs never import services.
- `jobs-never-reach-services`: jobs never reach a service through a helper either.
- `providers-no-local-media-lookup`: providers get prepared payloads and never look up uploads.
- `tools-no-orchestration`: tools never import jobs or services.
- `routes-call-services`: routes call services and root helpers, not server sublayers. Existing exceptions live in `docs/route-service-allowlist.json` as paths relative to `src/app/api`, each with the imports it already had. `tests/route-service-allowlist.test.ts` rejects a new import in a listed route, so the list can only shrink.

### Lint and test exemptions

- `src/server/tools/**/*.mjs` is exempt from the `server-only` import check. Those engine worker modules are copied into `engines/` and run in a child process or worker thread without the Next server runtime. Every other `.ts` and `.mjs` module under `src/server` imports `server-only` at the top. `tests/server-only.test.ts` scans both extensions and tests the exemption pattern with fixtures. Pure helpers under `src/server/tools` that the main server may load are listed in `PARENT_SHARED` in `tests/onnx-child-only.test.ts` and must not reach `onnxruntime-node`.
- `tests/**` keeps three lint exemptions in `eslint.config.mjs`: `@typescript-eslint/max-params`, `@typescript-eslint/no-floating-promises` and `no-restricted-syntax`. Test fixtures take arbitrary argument lists, start promises whose rejection is asserted later and use raw syntax that app rules forbid. App code rules are not relaxed.
- The `@next/next/no-img-element` override is scoped to the media components named in `eslint.config.mjs` that render server-sized `/api/thumbs` and `/api/media` sources. Other components keep the rule, and `next/image` stays forbidden.
- `tests/eslint-disable-budget.test.ts` counts inline disable directives across `src`, `tests`, `scripts` and `eslint-rules`. The cap is 84 and can only shrink.

## 3. Data model

All records are JSON on disk. Names are uuid based: `<uuid>.json`, `<uuid>.mp4`, `<uuid>.preview.png`.

### GenerationRecord (`videos/<uuid>.json`)

| Field                          | Meaning                                                                          | Writer                                             |
| ------------------------------ | -------------------------------------------------------------------------------- | -------------------------------------------------- |
| `id`, `createdAt`, `updatedAt` | Identity and clock                                                               | create route, every save                           |
| `status`                       | Lifecycle state                                                                  | submit queue, poller, download queue, cancel route |
| `input`                        | Exact panel state, canonical prompt slots                                        | create route                                       |
| `preset`                       | `id`, `title`, `slug` at submit time                                             | create route                                       |
| `source`                       | Provider kind, instance id, badge, title, workflow name and local flag at submit | create route                                       |
| `presetSnapshot`               | Loose preset copy: id, title, family                                             | create route                                       |
| `inputsSnapshot`               | Kind, name, source, transport per upload                                         | create route, run-submit                           |
| `submit`                       | Stage plus grace `notBefore` or progress                                         | create route, run-submit                           |
| `progress`                     | Percent, queue position and waiting reason                                       | poller                                             |
| `download`                     | `startedAt` while the file is queued or downloading                              | download queue                                     |
| `job`                          | OpenRouter job id, timestamps, expiry                                            | run-submit, poller                                 |
| `seedUsed`, `favorite`         | Resolved seed and user flag                                                      | create route, PATCH route                          |
| `cost`                         | Estimated and actual USD, price source                                           | create route, poller                               |
| `output`                       | Video, preview, dimensions, bytes                                                | download queue                                     |
| `error`                        | Last human-readable failure                                                      | any job step                                       |

### UploadItem (`uploads/<uuid>.json`)

| Field                                 | Meaning                          | Writer                |
| ------------------------------------- | -------------------------------- | --------------------- |
| `id`, `source`, `kind`, `mime`, `ext` | Identity and file type           | upload routes         |
| `originalName`, `target`, `sizeBytes` | Display and link target          | upload routes         |
| `width`, `height`, `durationSec`      | Probe results                    | upload routes         |
| `createdAt`, `missing`                | Age and missing linked source    | upload routes, browse |
| `remote`                              | R2 key, sha256, size, timestamps | run-submit            |

`source: link` points at a file in a connected folder, nothing is copied. `source: file` is a copy in `uploads/`.

### ImageRecord (`images/<uuid>.json`)

An image record carries the same `source` and `presetSnapshot` fields as a video record. Progress is video-only. The status set differs: `submitting`, `saving`, `completed`, `partial`, `failed` and `cancelled`.

### FolderItem (`data/folders.json`)

| Field     | Meaning              | Writer       |
| --------- | -------------------- | ------------ |
| `id`      | UUID                 | folder route |
| `name`    | Display name         | folder route |
| `path`    | Absolute folder path | folder route |
| `addedAt` | Sort key             | folder route |

### ToolRecord (`tools/<uuid>.json`)

| Field                          | Meaning                                                                                                                                                                                                | Writer                        |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------- |
| `id`, `createdAt`, `updatedAt` | Identity and clock                                                                                                                                                                                     | create route, queue           |
| `role`, `engine`               | `upscale`, `remove_background`, `segment`, `mask_apply`, `inpaint`, `upscale_video`, `remove_background_video`, `clean_up`, `restore`, `blur_background` or `smooth_motion`, and `builtin` or `custom` | create route                  |
| `source`                       | Record output or upload the tool reads                                                                                                                                                                 | create route                  |
| `inputs`, `masks`              | Role inputs and up to `MASK_LIMIT` mask refs                                                                                                                                                           | create route                  |
| `status`                       | `queued`, `running`, `waiting`, `downloading`, `saving`, `completed`, `failed` or `cancelled`                                                                                                          | queue and runners             |
| `progress`, `error`            | Percent and the last plain failure                                                                                                                                                                     | queue and runners             |
| `outputs`                      | Files with kind, role, width, height and duration                                                                                                                                                      | runner, then `completeSaving` |
| `binding`, `cost`              | Endpoint model and price                                                                                                                                                                               | create route, custom runner   |
| `sessionId`, `savedAs`         | Remote job id and the saved output name                                                                                                                                                                | custom runner, save route     |

### Built-in models (`models/<id>/`)

The manifest `src/core/models/builtin-models.ts` pins one `.tar.zst` archive per model to a GitHub release URL, a sha256, a byte count, a role, a tier and a memory floor. A download writes `<id>.tar.zst.part`, resumes with a Range request, verifies the hash, extracts the regular files at the archive root into a temp dir beside the target, then renames the dir into place. `.installed.json` records the archive hash, bytes, license and install time. A model counts as installed when that marker matches the manifest, and the archive is deleted after a successful install.

### Engine packs (`engines/<id>/<version>/`)

The manifest `src/core/engines/engine-pack.ts` pins the Linux NVIDIA CUDA pack to the official ONNX Runtime 1.31.1 release archive, its byte count, sha256, license and the two provider files. A download resumes a `.part` under `engines/.cache/<id>/<version>/`, verifies the size and hash, extracts only the provider files (nested archive paths allowed, absolute and parent paths, links and duplicate names rejected), writes `.pack.json` with the id, version, files and archive hash, and renames the folder into place. The folder is unusable unless the marker matches the manifest version of the shipped `onnxruntime-node`. The loader overlay lives under `runtime/onnxruntime/1.31.1/` and points its provider symlinks at the pack. Storage > Engines counts installed pack folders and ignores `.cache` and temp folders. The CUDA probe runs driver, CUDA 12, cuDNN 9, pack and benchmark in order and serves the Settings > Engine device row and pack list.

### MLX engine and its models (`engines/mlx/<version>/`, `engines/mlx-models/<id>/`)

`src/core/mlx/engine-release.json` pins the one engine this app version works with: version, release URL, byte count and sha256. The engine is a separate download, never part of the installer. It resumes from a `.part` file, and its hash is checked before it is unpacked and renamed into place. When the app starts and finds only an older engine, it downloads the pinned one and removes the old one after. Models stay where they are. A new engine has to load the libraries of all its runtimes before it replaces the old one. Until then, clips from before the restart wait, and their card says so. While `archiveUrl` is null, `mlx-bundle.tar.gz` in the storage root stands in for the release file.

Each model or LoRA is a folder with `model.json` and `files/`. `installedAt` is set after every file passed its hash.

The engine is wired in as an endpoint, not as a new kind of provider. `src/server/mlx/upai-server.ts` speaks upai/1 on a loopback port, and `system-endpoint.ts` adds it to the endpoint list while a model is installed. The picker, queue, History, sizes and references then work as for any custom endpoint. `src/server/mlx/worker.ts` starts one Python process and talks to it over stdin and stdout.

Before a run the app estimates its memory (`src/core/mlx/memory.ts`) and compares it with what is free, and with the limit in Settings (`mlxMemoryLimitGb` in `settings.json`, at most 75% of the Mac). A run that does not fit gets `stream` in its load message, and the engine then reads the layers from the disk while it runs. `src/core/mlx/streaming.ts` lists the models this was tried with. For any other one, and when streaming needs too much as well, the app asks before a run would swap.

The MLX server adds optional fields to upai/1 that the ComfyUI pack does not send, so they are not in the vendored spec:

- `icon` on a model: its brand icon key.
- `capabilities.frames.audio`: the model takes one audio track with frames, or without any. The clip follows it and keeps it as its sound. A job sends it as one `audio_url` item in `input_references`.
- `capabilities.loras`: LoRAs as `{ id, name, trigger }`. A job names them in `loras` as `{ id, strength }`, with a strength of 0 to 100.
- `capabilities.presets`: saved mixes as `{ id, name, resolution, loras }`. A job names one in `preset`, and the server adds its other settings.

### Edit stack (`edits/<record-id>/`)

`stack.json` holds `recordId`, `coverId` and `versions`. Each version has `id`, `parentId`, `toolId`, `file`, `width`, `height`, `hasAlpha`, `masks`, `label`, `status`, `error` and `createdAt`. Version files and their masks sit beside the stack. The record carries only `edits`: `count`, `coverId` and `hasAlpha`. The feed reads that summary, so a card shows the cover and the version count without opening the stack. A stack change writes the summary under the record lock.

Every writer calls `appendEditVersion`, which reads, patches and saves one stack under `withLock(recordId)` and seeds a missing stack from the root version. A parent id that is not already a version falls back to the cover, so a stale `fromVersionId` never forks. A version can carry `sound`: the ref of its original file and one volume for voice, music and effects. `src/server/sound-mix` then keeps the version id and points `file` at the mixed copy, `soundRev` in the record summary changes the player address, and linked uploads are linked again. The boot sweep and every delete know the original file. `saveEditStack` refuses to replace a stack that is present but unreadable, and code that decides about a write uses `readEditStackStrict`. `detach` copies one completed version into a new image record with a single `Original` version and leaves the source stack alone.

### Custom endpoints (`data/endpoints.json`)

| Field          | Meaning                                                                                                                                                                  | Writer         |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------- |
| `endpoints`    | id, label, badge, base URL, enabled, pricing, instance id and last health per endpoint. Last health is saved for history and logs only, never used as the current status | Settings save  |
| `badgeCounter` | Last badge number handed out, so a deleted number is never reused                                                                                                        | endpoints repo |

`data/endpoint-models/<id>.json` caches the upai/1 model lists for one endpoint: `fetchedAt`, `video`, `image` and `missingSince`. `CUSTOM_ENDPOINT_TOKENS` is one secret JSON map from endpoint id to bearer token. The raw token is never logged, and Settings shows only its last four characters.

The status is `Checking` until the first health result in this session (`endpointPhase` in `src/server/health/endpoint-health.ts`), then `ok` or the failure state. The 2 and 3 failure thresholds apply only after a success in the session.

### Runtime files

| File                 | Meaning                                                                                                       | Writer                          |
| -------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| `server.lock`        | PID, port, mode, start time and boot nonce                                                                    | instance lock                   |
| `desktop.json`       | Desktop port, window bounds, close hint, `auto_check_updates` and `last_update_check`, written under one lock | Tauri shell                     |
| `secrets.json`       | Local file storage on every OS: 0600 on macOS and Linux, current-user ACL on Windows; chosen in Settings > Keys or the confirmed Linux fallback | file secret backend             |
| `logs/server.log`    | Sidecar log                                                                                                   | Node server and Rust supervisor |
| `runtime/<version>/` | Extracted copy of the bundled Next server archive                                                             | Tauri shell on first launch     |

Desktop runs the sidecar from `runtime/<version>`, so Next cache writes never touch the signed bundle. First launch streams `Resources/server.tar.zst` into a `.staging-<pid>` folder, rejects paths and symlinks that leave the target, then renames the folder into place. The copy holds a `.upai-build` stamp copied from `Resources/server.build-id`. A missing or different stamp restages the copy, and the stamp is written last. A damaged archive removes the staging folder and shows a fatal error instead of leaving a half runtime. Older versions are removed after a successful boot.

The archive carries only the server. Every platform keeps `unplatform-ai-server` and `ffmpeg` as bundle sidecars beside the app binary, so the shell always spawns the sidecar and points `FFMPEG_PATH` at the bundled ffmpeg. The stamp is the server build id, compared whole. A version bump uses a new folder, and a same-version rebuild restages when `.next/BUILD_ID` changes.

## 4. Generation lifecycle

```
submitting/grace -> submitting/uploading -> submitting/sending
                                                  |
                                                  v
                    pending -> in_progress -> completed
                        |          |  |--> failed
                        |          |-----> cancelled
                        |----------------> expired
```

| Transition                                 | Writer                  | Lock      | Restart behavior                                 |
| ------------------------------------------ | ----------------------- | --------- | ------------------------------------------------ |
| create -> `submitting/grace`               | create route            | none      | `submit.notBefore` is absolute, so grace resumes |
| grace -> `uploading`                       | submit queue (max 2)    | record id | a grace record is rescheduled                    |
| `uploading` -> `sending`                   | run-submit              | record id | missing owner fails as interrupted               |
| `sending` -> `pending`                     | run-submit              | record id | missing owner fails as interrupted               |
| cancel in grace                            | cancel route            | record id | record and files are gone                        |
| `pending`/`in_progress` -> same or final   | poller (max 3 parallel) | record id | polling resumes at boot                          |
| completed job -> `download` -> `completed` | download queue (max 2)  | record id | a completed job without a file downloads again   |
| download -> `completed`                    | download queue          | record id | file and output fields are written together      |

`completed` is saved only after the mp4 exists. Download failures return the record to `in_progress` and retry up to `MAX_DOWNLOAD_RETRIES`.

The Generate, image and tool create routes accept an `Idempotency-Key` header. The server keeps a 10 minute in-memory map of seen keys (`src/server/services/idempotency.ts`), so a repeated POST with the same key never bills twice. A repeated Generate or image submit returns 409; a repeated tool create returns the same run. The map is lost on restart, so a retry after a restart is a new paid run. The client sends one key per click, and every submit path ignores a second click while its request is in flight.

For a custom endpoint, once a finished video or image result is safely saved, the app deletes it from ComfyUI. This runs only when the endpoint health reports `result_delete`, and it is best effort: a failed delete is logged once and never changes the record.

User-facing labels come from `src/core/status-help.ts`:

| Label       | Video state                      | Image state                  |
| ----------- | -------------------------------- | ---------------------------- |
| Processing  | `submitting/grace`, or `pending` | `submitting/grace`           |
| Uploading   | `submitting/uploading`           | `submitting/uploading`       |
| Sending     | `submitting/sending`             | `submitting/sending`         |
| Generating  | `in_progress`                    | `saving` or `in_progress`    |
| Downloading | `download` set                   | none, the write is immediate |
| Completed   | `completed`                      | `completed`                  |
| Failed      | `failed`                         | `failed` or `partial`        |
| Expired     | `expired`                        | `expired`                    |
| Cancelled   | `cancelled`                      | `cancelled`                  |

## 5. Prompts and slots

Stored form is canonical `@Image 1`, `@Video 1`, `@Audio 1`. Slots are positional per kind, in reference order.

Accepted loose forms, converted on submit: `@image 1`, `@img1`, `[image 1]`. Bare `Image 1` converts only when that slot exists and starts uppercase.

Each tab keeps its own prompt. `frames` submits frames only, `references` submits references only. Frames mode drops `end` when `start` is empty. Per-model chips use `preset.refLabel`, display labels always use `Image N` style.

Validation warns when a prompt mentions a slot that has no attached reference, and when inline media or the request total exceeds limits.

## 6. Inputs and transport

| Input                               | Handling                                                                                    |
| ----------------------------------- | ------------------------------------------------------------------------------------------- |
| File picked in the app              | Copied into `uploads/`, then sent by the preset transport                                   |
| File dropped or pasted              | Copied, same as above                                                                       |
| File linked from a connected folder | Path stored, original never moved                                                           |
| Pasted image                        | Re-encoded through sharp as sRGB, 4096 px ladder, transparency flattened or kept per preset |

Transport comes from `preset.inputTransport[kind]`. `auto` uses `url` when R2 is configured, else `base64`. Video and audio on R2 become presigned links with `REMOTE_LINK_TTL_SEC` lifetime. Keys are content addressed: `refs/<sha256><ext>`. Uploads are de-duplicated with `putOnce`. A `remoteCap` lock wraps the cap check and the put. The cap counts the listed `refs/` objects when the store can list, else the tracked upload sizes. The daily sweep removes objects unused for `REMOTE_UNUSED_DAYS` and untracked objects older than the link TTL.

If a provider rejects base64 input, submit retries once with all media as URLs. A missing R2 for a `url` transport blocks validation before submit.

Custom video and audio references use `upload`: the app hashes the file, asks the endpoint for an upload, then sends video and audio to ComfyUI. Images and frames stay inline as data URLs. Every custom request is pinned to the endpoint origin: scheme, host and port must match, and a redirect is refused.

## 7. Presets

`src/core/presets/` is the only model registry. Each model has one file under its family folder, shared family files hold everything that does not differ. A preset controls duration, resolutions, aspect ratios, frames, audio, reference counts and per-kind limits, transport, prompt length, seed support, output sizes, labels, pricing keys, content policy and picker hints.

Image presets live under `src/core/presets/image`, including the Meta family (`muse-image-2`, title Muse Image 2) with 8 resolutions, 25 aspect ratios and flat per-image pricing.

| Model                 | Duration | Resolutions           | References (images / videos / audio) | Needs R2 for |
| --------------------- | -------- | --------------------- | ------------------------------------ | ------------ |
| Wan 3.0               | 2-30 s   | 480p, 720p, 1080p     | 10 / 5 / 5                           | video, audio |
| Wan 3.0 Prime         | 2-30 s   | 480p, 720p, 1080p     | 10 / 5 / 5                           | video, audio |
| Happy Wan             | 2-45 s   | 480p, 720p, 1080p     | 10 / 5 / 5                           | video, audio |
| Seedance 2.0          | 4-15 s   | 480p, 720p, 1080p, 4K | 9 / 3 / 3                            | video        |
| Seedance 2.0 Mini     | 4-15 s   | 480p, 720p            | 30 / 10 / 10                         | video        |
| Seedance 2.5          | 4-30 s   | 480p, 720p, 1080p     | 30 / 10 / 10                         | video        |
| Seedance 2.5 Flash    | 4-30 s   | 480p, 720p            | 30 / 10 / 10                         | video        |
| Seedance 2.6          | 4-30 s   | 720p, 1080p, 4K       | 30 / 10 / 10                         | video        |
| FLUX 3.1 Video        | 5-20 s   | 720p, 1080p, 2K, 4K   | 10 / 5 / 5                           | video, audio |
| Gemini Omni 1.2 Flash | 3-15 s   | 360p, 720p, 1080p, 4K | 10 / 5 / 0                           | video        |
| MiniMax H3            | 5-15 s   | 2K                    | 10 / 5 / 5                           | video, audio |
| MiniMax H3 Max        | 5-15 s   | 480p, 768p            | 10 / 0 / 0                           | none         |
| Muse Video 2          | 4-30 s   | 720p                  | 20 / 1 / 1                           | video, audio |

Image presets live under `src/core/presets/image`, one file per family and one file per model. They define resolutions or a fixed size, aspect ratios, quality and background controls, reference limits, seed support and pricing. `IMAGE_PRESETS` in `image/index.ts` is the picker order and the source of the image model table in the README.

### Custom models

Custom presets are runtime data, not files. Each enabled endpoint serves its cached upai/1 model list, and `mapCustomModel` turns each model into a preset with id `custom.<endpointId>.<modelId>`. The mapper keeps every non-empty resolution and aspect ratio name the endpoint offers, in endpoint order, so a name outside the static lists is still selectable. It rounds the duration to its step, maps output sizes, reference counts, frames, seed, prompt limit and count, and prices the run at `perRun` from the model price. Invalid defaults, empty lists and an invalid duration produce no preset, each with a warning. Malformed sizes are dropped with a warning.

A model is `ready`, `stale` or `invalid`. Ready is available. Stale is available with a reason and Generate is blocked until the workflow is saved again in ComfyUI. Invalid is disabled, with the reason from the pack. A model missing from a fresh model list stays selectable as missing for `CUSTOM_MISSING_KEEP_DAYS`, then disappears.

Each model holds `bindings` in priority order. A binding is `provider`, `modelId` and `pricing`, plus `transport` per media kind for video. The first binding whose provider is configured wins. A record stores the chosen provider and model id at submit time, so polling and download keep using that provider after settings change.

Model data is shared, adapters are not. `src/core/providers/registry.ts` holds descriptors only. `src/server/providers/registry.ts` hard-codes the video factories and takes image factories through `registerImageProvider` at boot, so mock selection stays in the composition root.

Pricing is serializable data under `src/core/pricing`. A binding's `pricing` holds a `formula` (`perSecond`, `videoTokens`, `perImage`, `imageTokens`, `megapixel`), ordered `skuRules`, a `fallback` SKU table and optional token facts. Each rule has `when` conditions (`resolution`, `quality`, `aspect`, `hasVideoInput`, `audio`, `hasTier`) and a `key` where `{resolution}`, `{quality}`, `{aspect}` and `{tier}` are replaced. The first matching rule wins. `tiers` maps a resolution to its SKU suffix, for example `1080p` to `_1080p`. `tokens` holds model token counts, which are preset facts, not provider data. `quote({ preset, binding, ctx, skus })` returns the per-unit and total price for either kind. An image estimate multiplies the quoted image price by the requested count, then adds the reference token cost for token-priced models.

`/api/models` returns one catalog entry per preset. `available` means the provider lists the model. `missing` means the model is absent from the list and the endpoint listing answers 404 or has no endpoints. `unverified` means the model list cannot be read, or the model is absent but the endpoint listing is present or unknown. `no_provider` means no binding has a configured key. Availability is the model list plus the endpoint listing, never capability drift. The catalog controls picker availability and price only. It never narrows preset capabilities at runtime.

Live pricing goes through the adapter registry in `src/server/pricing/live.ts`. `registerLivePricing(provider, kind, loader)` wires one loader per provider and kind. OpenRouter video reads `/api/v1/videos/models` for SKUs and `/api/v1/models/{author}/{slug}/endpoints` for the live `pricing.discount`, then applies `effective = list * (1 - discount)`. OpenRouter image reads each `/api/v1/images/models/{id}/endpoints`, maps lines to `${billable}_${variant ?? 'base'}_${unit}` and keeps the highest rate per key. A new provider adds an adapter and presets, never an engine change. Estimates and create store `priceSource: 'live' | 'fallback'`. Mock and fallback modes always use list prices. The Quality popover shows the struck list rate and the effective rate, plus a `% off` hint when a discount exists. No HTML scraping.

`minDuration` raises the selectable floor to `minBillableSec` when it is higher. The shortest selectable duration is 5 s on Wan and 4 s on Seedance. Wan presets bill at least 5 s, so a 2 s request costs 5 × the effective rate. `usage.cost` is the truth, and stored `pricePerSec` stays the raw rate.

Adding a model:

1. Read `/api/v1/videos/models` and the provider page for reference kinds and formats.
2. Add or reuse a family file under `src/core/presets/<family>/`. A model file holds only what differs from the family.
3. Add the preset to `VIDEO_PRESETS` in `index.ts`, including pricing SKUs and fallbacks.
4. Run `pnpm vitest run tests/presets-contract.test.ts`.
5. Make one cheap real generation and record the result in the preset comment.
6. Update the models table above.

## 8. Concurrency

| Gate               | Limit                               | Purpose                                                                                                             |
| ------------------ | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Active generations | 4 per kind                          | `MAX_ACTIVE_JOBS` for video and `IMAGE_MAX_ACTIVE` for image, each checked and inserted under one lock per kind     |
| Custom submit      | `max_running` per endpoint instance | `submitCustomJob` holds one shared slot per instance until the job id arrives, for video, image and tool jobs. Endpoints that report the same `instance_id` share one limit, default 1. |
| `withLock(key)`    | 1 per key                           | Record, `upload:<id>`, `folders`, `secrets`, `compat:<hash>`                                                        |
| Submit queue       | 2 active                            | Upload and send jobs                                                                                                |
| Poller             | 3 parallel                          | OpenRouter status reads                                                                                             |
| Download queue     | 2 active                            | Video downloads and previews                                                                                        |
| `thumbQueue`       | 2 active                            | Thumbnail renders                                                                                                   |
| `imageEncodeQueue` | 2 active                            | Image re-encode at upload                                                                                           |
| `compatQueue`      | 2 active                            | Webview-safe copies                                                                                                 |
| Tool runs          | 1 built-in at a time                | `TOOL_LOCAL_PARALLEL`, one runtime per worker                                                                       |
| Model downloads    | 1 at a time                         | `modelDownload` limiter                                                                                             |

The media caps use `createLimiter` (`src/server/sync/limiter.ts`). `globalState` keeps one singleton per process even when Next loads a module twice. `server.lock` prevents two servers from sharing one data folder. Health returns the boot nonce publicly, and a live owner with the same nonce makes the new process exit with code 75. A stale lock is replaced.

Engine, sharp and ffmpeg work share `ENGINE_THREAD_CAP` = 4: ONNX intra-op threads, server and engine sharp concurrency, and ffmpeg `-threads`. The server keeps normal priority on every OS so it keeps answering the UI. Server sharp stays at the shared cap. On Linux nice is per thread, so the engine child is started through `nice` and also lowers its own main thread in `early-priority.mjs` before ONNX or tool modules load; later threads inherit the value. On Windows the engine child keeps process-wide `BELOW_NORMAL` priority. ffmpeg children start below normal on every platform. `E2E=1 E2E_ENGINE_PRIORITY=normal` disables the lowering for comparisons.

Update checks run 15 s after launch, then every 12 h while auto-check is on (`UPDATE_CHECK_DELAY_MS`, `UPDATE_CHECK_INTERVAL_MS`). The toast and Settings share one install action, which keeps the downloaded bytes for a retry after cancel. Every install stops the server first. A failed install clears the stop flags, starts the sidecar again and waits for ready before the error reaches the UI, so the app stays usable on the running version. A failed restart is appended to the same message, and the raw installer error goes only to the desktop log.

## 9. Secrets and session

Lookup order per key: environment variable, then the selected storage backend, the OS keychain or desktop bridge in `system` mode, or `secrets.json` in `file` mode. Env values are read-only in Settings. `getSecret` reads memory only, and `onSecretsChange` clears dependent caches such as the R2 store.

The storage choice is `system` or `file`, saved in `data/settings.json`. Before reading, the system backend runs a silent probe that returns names only: `has-access`, `needs-access`, `no-keys`, `no-secure-store` or `failed`. `needs-access` waits for the explanation prompt (`explain`), unowned keys wait for the restore prompt, a denied or failed probe sets `denied` and `loadError`, and Settings shows the denied panel with Try again and Use a file instead. `not-now` dismisses the explanation until restart, and dismissing restore keeps `restoreAvailable` true so Settings > Keys offers Restore keys until keys are restored or saved. On Linux without a Secret Service keyring the server selects the file backend with `requiresFileConsent` until the user confirms Save to file; Cancel never writes. `switchSecretStorage` runs under the `secrets` lock, copies every key to the target, verifies the target, then deletes the source, restoring both sides on failure before the choice is persisted. The file is `secrets.json` at `STORAGE_ROOT`, read back only when no group or other permission bits are set and the owner is the current uid on POSIX, or with a current-user ACL check on Windows; the write grants that ACL after the atomic write.

Desktop uses a bridge to the Rust shell over newline-delimited JSON on stdin/stdout. Node never calls the keychain in desktop mode. The webview never receives key values, only status with the last four characters.

macOS and Linux keep one keychain item, `secrets`, with every name in one JSON map, and the app caps no item there. Windows Credential Manager rejects a blob above 2560 bytes, so Windows keeps one item per name. Every value is capped at 2048 bytes on write and on read. Migration runs on the first read: macOS and Linux merge leftover per-name items into the single item after a verified read-back and then delete them, Windows copies the old single item into per-name items and drops it only when every write worked. A corrupt item is a read error, never an empty map, and a later save never overwrites it. An oversized per-name item is also an error, and one failed per-name read fails the whole read.

Desktop writes one 0600 JSON file with the session token, the parent secret and the boot nonce, passes its path in `APP_TOKEN_FILE`, and the server reads and deletes it at boot. Browser mode mints a token at boot and prints `http://127.0.0.1:<port>/session#t=<token>` once. Writes without a session return 401 in every mode. Only the parent secret can register a save-dialog path. The shell then opens `/session#t=<token>`. The fragment never reaches the server: the page POSTs the token to `/api/session`, gets an HttpOnly `SameSite=Strict` cookie, and replaces the URL with `/`. `assertLocalRequest` enforces host, origin, `sec-fetch-site`, JSON content type and the session. Health and session routes opt out of the session check.

## 10. Platform layer

| Capability             | Browser              | Desktop                                                                                             |
| ---------------------- | -------------------- | --------------------------------------------------------------------------------------------------- |
| Choose files or folder | file input fallback  | native dialog plugin                                                                                |
| Drag and drop paths    | web drop event       | Tauri drag-drop events                                                                              |
| Notifications          | Web Notification API | notification plugin                                                                                 |
| Open links             | `window.open`        | opener plugin, scoped to `openrouter.ai`, `dash.cloudflare.com`, `github.com/jefoce/unplatform-ai*` |
| Save video             | download anchor      | native save dialog                                                                                  |
| Confirm discard        | `window.confirm`     | native confirm                                                                                      |
| Updates                | none                 | `update_info`, `update_check`, `update_install`, `update_set_auto`, `update_open_release`           |

Only `src/lib/platform/desktop.ts` imports Tauri packages. Features call the `Platform` interface.

### Glass levels and the fallback probe

Levels are `full`, `light` and `off`. The stored default is `full`. Linux offers only `light` and `off`, and a stored `full` is clamped to `light` because backdrop blur renders wrong there. `full` runs a probe on load and on window focus: frame durations over `FALLBACK_PROBE_MS` = 2 s, nearest-rank p95, and a p95 above `FALLBACK_P95_MS` = 25 ms in three windows in a row drops the effective level to `light` without changing the stored choice. One smooth window ends the probe, so a page that is only slow while it opens keeps Full. Light uses an 88% tint and no blur, Full an 80% tint plus blur. Controls use a tint and rim without a backdrop filter. Controls nested inside a glass surface use `glass-control` for tint and rim, never an opaque fill. The perf suite compares requested Full (applied Light on Linux) with Off during a mock tool run at 1440 in `perf/linux-glass-tool-run` and reports both rows in the perf summary.

## 11. Bounds

| Constant                          | Value                                                | Meaning                                                                        |
| --------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------ |
| `ACTIVE_GENERATIONS_WRITE_MS`     | 60000                                                | Interval that persists the active generation ids                               |
| `AUTOPLAY_DELAY_MS`               | 500                                                  | Stay before a viewer loads its first frame                                     |
| `BLUR_PREVIEW_MAX_SIDE_PX`        | 1024                                                 | Long side cap for a blur preview render                                        |
| `BLUR_SATURATION`                 | 1.5                                                  | Saturation applied to the pre-blurred stage backdrop                           |
| `BLUR_SIGMA`                      | 8                                                    | Gaussian sigma of the pre-blurred stage backdrop                               |
| `BLUR_WIDTH`                      | 96                                                   | Pre-blurred stage backdrop width                                               |
| `CARD_COMPACT_HEIGHT`             | 220                                                  | Tiles shorter than this use compact card actions                               |
| `CLEAN_UP_MAX_SIZE.height`        | 2880                                                 | Clean up source height                                                         |
| `CLEAN_UP_MAX_SIZE.width`         | 5152                                                 | Clean up source width, the pixel cap is the product                            |
| `COMFY_WORKFLOW_MAX_BYTES`        | 20000000                                             | Largest ComfyUI workflow file that can be converted                            |
| `COMFY_WORKFLOW_MAX_DEPTH`        | 32                                                   | Subgraphs inside subgraphs in a workflow                                       |
| `COMFY_WORKFLOW_MAX_NODES`        | 50000                                                | Nodes in a workflow, every placed subgraph counted                             |
| `COMFY_WORKFLOW_MAX_WIRING`       | 100000                                               | Inputs, outputs and links in a workflow, counted the same way                  |
| `CREDITS_FOCUS_STALE_MS`          | 30000                                                | Focus refresh when the last credits fetch is older                             |
| `CREDITS_POLL_MS`                 | 60000                                                | Credit balance refresh interval                                                |
| `CREDITS_SETTLE_MS`               | 15000                                                | Follow-up credits refresh after a job finishes                                 |
| `CREDITS_SETTLE_WINDOW_MS`        | 120000                                               | Window for a newly seen settled record to trigger a refresh                    |
| `CREDIT_DANGER_USD`               | 0.5                                                  | Balance that shows the danger color                                            |
| `CREDIT_WARN_USD`                 | 2                                                    | Balance that shows the warning color                                           |
| `CUSTOM_CATALOG_MIN_REFRESH_MS`   | 15000                                                | Shortest gap between automatic custom catalog refreshes                        |
| `CUSTOM_CHECK_TIMEOUT_MS`         | 3000                                                 | Fresh availability check timeout on Generate                                   |
| `CUSTOM_DURATION_MAX_SEC`         | 120                                                  | Longest duration a custom model may advertise                                  |
| `CUSTOM_DURATION_OPTIONS_MAX`     | 64                                                   | Most quick-pick duration options kept from one custom model                    |
| `CUSTOM_IMAGE_MAX_WAIT_MS`        | 900000                                               | Longest wait for one custom image job                                          |
| `CUSTOM_MISSING_KEEP_DAYS`        | 30                                                   | Days a missing custom model stays in the cache                                 |
| `CUSTOM_REF_TOTAL_SEC`            | 30                                                   | Combined reference seconds custom presets advertise                            |
| `CUSTOM_TOOL_IMAGE_MAX_BYTES` | 268435456 | Largest image accepted from a custom tool |
| `HISTORY_SORT_CACHE_MAX` | 16 | Filter sets the sorted History keeps between writes |
| `CUSTOM_VIDEO_DOWNLOAD_MAX_BYTES` | 536870912                                            | Largest video download accepted from a custom endpoint                         |
| `CUSTOM_VIDEO_MAX_WAIT_MS`        | 3600000                                              | Longest wait for one custom video job or video tool run                        |
| `DEPTH_MAP_HIGH_INPUT_SCALE`      | 2                                                    | Depth High runs the model at this multiple of its standard side                |
| `DETAILS_MIN_WIDTH`               | 240                                                  | Minimum details panel width                                                    |
| `DOCKED_PANEL_EDGE_GAP`           | 16                                                   | Gap between a docked panel and the viewport edges                              |
| `DOCKED_PANEL_WIDTH`              | 560                                                  | Default docked panel width, the video picker size                              |
| `DOWNLOAD_STAGGER_MS`             | 300                                                  | Delay between batch download starts                                            |
| `EDITOR_CLIPS_MAX`                | 50                                                   | Timeline clips in one project                                                  |
| `EDITOR_CLIP_CUES_MAX`            | 2000                                                 | Captions in one timeline clip                                                  |
| `EDITOR_EXPORT_FILES_KEPT`        | 3                                                    | Finished exports that wait for a download or for another place                  |
| `EDITOR_ID_MAX_CHARS`             | 100                                                  | Id of a timeline clip or track                                                 |
| `EDITOR_MAX_BODY_BYTES`           | 16777216                                             | One timeline project, preview or export request                                |
| `EDITOR_PROJECT_CUES_MAX`         | 6000                                                 | Captions in one timeline project                                               |
| `EDITOR_PROJECT_MAX_BYTES`        | 8388608                                              | One stored timeline project                                                    |
| `EDITOR_PROJECT_MAX_SEC`          | 3600                                                 | Length of a timeline project                                                   |
| `EDITOR_TITLE_CACHE_MAX_BYTES`    | 2147483648                                           | Disk space for drawn titles, kept for a day                                    |
| `EDITOR_TITLE_FRAMES_MAX`         | 240000                                               | Frames of moving titles in one render                                          |
| `EDITOR_TITLE_MAX_BYTES`          | 33554432                                             | One drawn title                                                                |
| `EDITOR_TITLE_MAX_EDGE`           | 4128                                                 | Longest side of a drawn title in pixels                                        |
| `EDITOR_TITLE_PICTURES_MAX`       | 20000                                                | Different title pictures in one render                                         |
| `EDITOR_TRACKS_MAX`               | 8                                                    | Timeline tracks per kind                                                       |
| `ENCODER_MAX_SIDE_PX`             | 65535                                                | Largest output side the image and video encoders store                         |
| `ENDPOINT_FAILURE_THRESHOLD`      | 2                                                    | Consecutive failures before an idle endpoint is reported offline               |
| `ENDPOINT_HEALTH_MAX_AGE_MS`      | 30000                                                | A health state older than this is refreshed on the next use                    |
| `ENDPOINT_CAPACITY_MAX_AGE_MS` | 600000 | A reported `max_running` older than this counts as 1 |
| `ENDPOINT_JOB_FAILURE_THRESHOLD`  | 3                                                    | Consecutive failures before an endpoint with a running job is reported offline |
| `ENDPOINT_TEST_CACHE_LIMIT`       | 32                                                   | Cached server tests kept in memory, oldest insertion evicted first             |
| `EXPORT_TOKEN_TTL_MS`             | 600000                                               | Window to use a save-dialog path                                               |
| `ENGINE_PACK_MAX_EXTRACTED_BYTES` | 1073741824                                           | Extracted bytes allowed for one engine pack archive                            |
| `ENGINE_PROBE_CACHE_MS`           | 10000                                                | Cached CUDA readiness result age before the probe runs again                   |
| `ENGINE_START_STDERR_CHARS`       | 65536                                                | Child stderr characters kept when an engine fails to start                     |
| `ENGINE_START_STDERR_LINES`       | 20                                                   | Child stderr lines kept when an engine fails to start                          |
| `FALLBACK_P95_MS`                 | 25                                                   | Glass frame-time p95 above which Full drops to Light                           |
| `FALLBACK_PROBE_MS`               | 2000                                                 | Glass fallback probe window at startup and on focus                            |
| `FETCH_TIMEOUTS.submit`           | 300000                                               | Submit request timeout                                                         |
| `FETCH_TIMEOUTS.poll`             | 30000                                                | Poll request timeout                                                           |
| `FETCH_TIMEOUTS.content`          | 600000                                               | Video download timeout                                                         |
| `FETCH_TIMEOUTS.meta`             | 15000                                                | Metadata and test timeout                                                      |
| `FFMPEG_TIMEOUTS.probe`           | 15000                                                | Probe timeout                                                                  |
| `FFMPEG_TIMEOUTS.frame`           | 30000                                                | Frame extraction timeout                                                       |
| `FFMPEG_TIMEOUTS.compatBase`      | 30000                                                | Base compat transcode timeout                                                  |
| `FFMPEG_TIMEOUTS.compatPerSec`    | 10000                                                | Extra compat time per second                                                   |
| `FFMPEG_TIMEOUTS.compatMax`       | 600000                                               | Compat transcode cap                                                           |
| `FFMPEG_TIMEOUTS.mock`            | 60000                                                | Mock ffmpeg timeout                                                            |
| `FFMPEG_TIMEOUTS.videoExtract`    | 900000                                               | Video tool frame extraction timeout                                            |
| `FFMPEG_TIMEOUTS.videoEncode`     | 900000                                               | Video tool re-encode timeout                                                   |
| `GREEN_SCREEN_ALPHA_MIN`          | 32                                                   | Matte alpha below this becomes pure green                                      |
| `FLATTEN_LUMINANCE`               | 0.6                                                  | Luminance threshold for flattening transparency                                |
| `GRACE_STALE_MS`                  | 60000                                                | Grace older than this at boot is cancelled, not sent                           |
| `HIDDEN_POLL_MS`                  | 15000                                                | Slower history tick while the page is hidden                                   |
| `HISTORY_BATCH_MAX`               | 200                                                  | Records in one batch action                                                    |
| `HISTORY_GRID_GAP`                | 12                                                   | History grid gap                                                               |
| `HISTORY_MAX_PAGE_SIZE`           | 50                                                   | Maximum history page size                                                      |
| `HISTORY_PAGE_SIZE`               | 20                                                   | Default history page size                                                      |
| `HISTORY_POLL_MS`                 | 4000                                                 | History refresh interval                                                       |
| `HISTORY_SCROLL_DELAY_MS`         | 300                                                  | Delay before restoring the scroll position                                     |
| `IMAGE_COUNT_MAX`                 | 4                                                    | Largest image count one image generation requests                              |
| `IMAGE_RECORD_COUNT_MAX`          | 10                                                   | Largest image count a stored record can hold                                   |
| `IMAGE_GRID_GAP`                  | 4                                                    | Image grid gap                                                                 |
| `IMAGE_ISLAND_HEIGHT_PX`          | 48                                                   | Image island surface height                                                    |
| `IMAGE_ISLAND_TOP_PX`             | 8                                                    | Image island offset from the top edge                                          |
| `IMAGE_MAX_ENCODED_MB`            | 8                                                    | App cap per encoded image                                                      |
| `IMAGE_MAX_SIDE_PX`               | 4096                                                 | Long side cap for reference images                                             |
| `IMAGE_OUTPUT_MAX_BYTES`          | 50331648                                             | Largest image output accepted per image in one response                        |
| `IMAGE_REFERENCE_MAX`             | 16                                                   | References on one image generation                                             |
| `IMAGE_REFERENCE_MAX_MB`          | 5                                                    | Reference image size cap                                                       |
| `IMAGE_REFERENCE_MAX_SIDE_PX`     | 2048                                                 | Reference image side cap                                                       |
| `IMAGE_ROW_MAX_HEIGHT`            | 640                                                  | Masonry row height cap                                                         |
| `IMAGE_ROW_MIN_HEIGHT`            | 150                                                  | Shortest masonry row, shorter rows crop the tile                               |
| `IMAGE_ROW_OVERSCAN`              | 2                                                    | Masonry rows rendered outside the viewport                                     |
| `IMAGE_SUBMIT_PARALLEL`           | 2                                                    | Image submit calls running at once                                             |
| `INFER_DEADLINE_MS`               | 300000                                               | Longest one engine inference may run before the child counts as hung           |
| `LIVE_PROGRESS_INTERVAL_MS`       | 250                                                  | Minimum gap between live progress store updates                                |
| `LOCK_BOOT_GRACE_MS`              | 60000                                                | Live owner with a younger lock is still starting                               |
| `LOW_RES_MIN_PX`                  | 300                                                  | Low-resolution threshold                                                       |
| `MAX_ACTIVE_JOBS`                 | 4                                                    | Active video generations allowed at once                                       |
| `IMAGE_MAX_ACTIVE`                | 4                                                    | Active image generations allowed at once, counted apart from video             |
| `MAX_DOWNLOAD_RETRIES`            | 5                                                    | Download attempts before failing                                               |
| `MAX_DOWNLOADS`                   | 2                                                    | Parallel file downloads                                                        |
| `MAX_FAVORITE_EPOCHS`             | 1000                                                 | Favorite ids kept so a slow poll cannot revert a recent pick                   |
| `MAX_IDS`                         | 100                                                  | Ids accepted in one history ids filter or reference plan                       |
| `MAX_IMAGE_PIXELS`                | 268435456                                            | Decode cap for user images                                                     |
| `MAX_INLINE_MEDIA_MB`             | 50                                                   | Per-file inline media cap                                                      |
| `MAX_JOB_AGE_MIN`                 | 360                                                  | Age after which active jobs expire                                             |
| `MAX_PROVIDER_B64_CHARS`          | 89478486                                             | Base64 image cap before decode                                                 |
| `MAX_JSON_BODY_BYTES`             | 1048576                                              | One JSON request body                                                          |
| `MAX_REQUEST_MB`                  | 64                                                   | Total encoded request cap                                                      |
| `MAX_UPLOAD_BYTES`                | 67108864                                             | Multipart request cap                                                          |
| `MAX_UPLOAD_FILES`                | 20                                                   | Files accepted in one multipart upload                                         |
| `MASK_BRUSH_MAX_RADIUS_PX`        | 512                                                  | Largest mask brush radius                                                      |
| `MASK_BRUSH_MIN_RADIUS_PX`        | 1                                                    | Smallest mask brush radius                                                     |
| `MASK_COLOR_MATCH_MIN_RING_PX`    | 500                                                  | Smallest ring that carries a color mean                                        |
| `MASK_COLOR_MATCH_RING_PX`        | 24                                                   | Ring width used for the color match                                            |
| `MASK_COLOR_MATCH_STRENGTH`       | 0.7                                                  | Share of the color transfer applied per area                                   |
| `MASK_COMPOSITE_FEATHER_PX`       | 3                                                    | Soft edge when a mask result is composited back                                |
| `MASK_STAMP_CACHE_LIMIT`          | 24                                                   | Brush stamps kept in the raster cache                                          |
| `MASK_FEATHER_MAX_PX`             | 32                                                   | Largest feather radius                                                         |
| `MASK_BAND.ratio`                  | 0.03                                                 | Border mix band share of the region short side                                 |
| `MASK_BAND.minPx`                  | 16                                                   | Smallest border mix band before the margin cap                                 |
| `MASK_DOF.tilePx`                  | 8                                                    | Sharpness tile size for the Natural defocus band                               |
| `MASK_DOF.blurPx`                  | 2                                                    | Box blur radius used to match a softer source                                  |
| `MASK_DOF.bandScale`               | 3                                                    | Largest adaptive border band multiplier                                        |
| `MASK_DOF.depthEdge`               | 0.08                                                 | Normalized depth jump that divides depth layers                                |
| `MASK_TONE.blurPx`                 | 8                                                    | Box blur radius for the Natural band tone match                               |
| `MASK_TONE.strength`               | 0.5                                                  | Share of the band low-frequency tone difference applied                       |
| `MASK_LIGHT.cell`                  | 360                                                  | Short side divided by this gives the light spill cell size                    |
| `MASK_LIGHT.reach`                 | 0.18                                                 | Farthest light spill outside the mask as a share of the short side            |
| `MASK_LIGHT.reachMask`             | 0.55                                                 | Cap on light spill reach as a share of the mask short side                    |
| `MASK_LIGHT.window`                | 0.055                                                | Light spill guided filter window as a share of the short side                  |
| `MASK_LIGHT.eps`                   | 0.0025                                               | Regularization added to the source covariance diagonal                        |
| `MASK_LIGHT.dead`                  | 1.5                                                  | Light correction below this magnitude is dropped                              |
| `MASK_LIGHT.ramp`                  | 0.028                                                | Detail falloff inside the region edge as a share of the short side            |
| `MASK_LIGHT.close`                 | 0.011                                                | Support gap closed before the detail falloff as a share of the short side     |
| `MASK_LIGHT.hf`                    | 14                                                   | High-frequency difference that down-weights a cell                            |
| `MASK_LIGHT.object`                | 100                                                  | Colour difference that down-weights a new object                              |
| `MASK_LIGHT.gate`                  | 6                                                    | 90th percentile light level below which the composite is unchanged            |
| `MASK_RING_REPAIR.threshold`       | 0.25                                                 | Mean Lab gradient excess over the source that starts ring repair              |
| `MASK_RING_REPAIR.ringPx`          | 5                                                    | Width each side of the mask edge covered by the repair ring                    |
| `MASK_RING_REPAIR.featherPx`       | 2                                                    | Feather blending the repaired ring into the composite                          |
| `MASK_AREA_CONTEXT`                | 0.25                                                 | Minimum context pad each side of a cropped mask request, as a region fraction   |
| `MASK_GROW_MAX_PX`                | 32                                                   | Largest grow or shrink radius                                                  |
| `MASK_RUN_POLL_MS`                | 800                                                  | Poll interval while a mask run waits                                           |
| `MASK_SAVE_DEBOUNCE_MS`           | 600                                                  | Delay before the mask set is written back                                      |
| `MASK_SET_CACHE_LIMIT`            | 4                                                    | Version mask sets kept in memory                                               |
| `MASK_SEGMENT_DRAG_PX`            | 4                                                    | Smallest drag that becomes a segment box                                       |
| `MASK_UNDO_STEPS`                 | 50                                                   | Mask region deltas kept for undo                                               |
| `MATTING_ALPHA_THRESHOLD`         | 0.5                                                  | Alpha cut point for the hard edge mode                                         |
| `MATTING_DYNAMIC_SIDE_PX`         | 1024                                                 | Matting input side when the model shape is symbolic                            |
| `MASK_LIMIT`                      | 8                                                    | Most masks one image version stores                                            |
| `MEDIA_WIDTH_RETRY_FRAMES`        | 30                                                   | Frames the media width hook retries a zero measurement                         |
| `MODEL_CATALOG_TTL_MS`            | 60000                                                | Model catalog cache lifetime                                                   |
| `MODEL_LIST_MAX_PAGES`            | 20                                                   | Model list pages followed before the list is incomplete                        |
| `MODEL_POOL_IDLE_MS`              | 300000                                               | Idle time before a pooled ONNX model unloads                                   |
| `MODEL_POOL_MAX`                  | 3                                                    | Loaded ONNX models kept at once                                                |
| `MOCK_GENERATE_MS`                | 6000                                                 | Mock generation duration                                                       |
| `MOCK_QUEUE_MS`                   | 3000                                                 | Mock queue duration                                                            |
| `OPENROUTER_VIDEO_MAX_BYTES`      | 2147483648                                           | Largest video download accepted from OpenRouter                                |
| `PACK_INSTALL_WAIT_MS`            | 120000                                               | How long one click waits for ComfyUI Manager                                   |
| `PACK_POLL_MS`                    | 1000                                                 | Pause between two questions about a running pack install                       |
| `PACK_REQUEST_TIMEOUT_MS`         | 10000                                                | One request to ComfyUI Manager                                                 |
| `PACK_RESTART_WAIT_MS`            | 90000                                                | How long one click waits for ComfyUI to come back                              |
| `POLL_INTERVAL_MS`                | 8000                                                 | Job polling interval                                                           |
| `POLL_PARALLEL`                   | 3                                                    | Parallel status polls                                                          |
| `PREVIEW_AT_SEC`                  | 0.5                                                  | Preview frame time                                                             |
| `PREVIEW_GRACE_MS`                | 30000                                                | How long a finished video may keep polling for its poster                      |
| `PREVIEW_MAX_WIDTH`               | 1920                                                 | Preview frame max width                                                        |
| `PREVIEW_WIDTH`                   | 640                                                  | Default poster request width                                                   |
| `PRICE_DEBOUNCE_MS`               | 500                                                  | Price and estimate debounce                                                    |
| `PRICING_FALLBACK_TTL_MS`         | 300000                                               | Fallback price cache lifetime                                                  |
| `PRICING_VERSION`                 | 1                                                    | Pricing formula version stamped on stored costs                                |
| `PRICING_LIVE_TTL_MS`             | 3600000                                              | Live price and discount cache lifetime                                         |
| `PROVIDER_FAILING_WINDOW_MS`      | 3600000                                              | Two provider failures inside this window mark a model as failing               |
| `PROVIDER_RAW_MAX_CHARS`          | 500                                                  | Raw provider text kept per failure                                             |
| `REMOTE_FREE_GB`                  | 10                                                   | Cloudflare free R2 storage                                                     |
| `REMOTE_LINK_TTL_SEC`             | 7200                                                 | Presigned R2 link lifetime and orphan sweep cutoff                             |
| `REMOTE_MAX_GB`                   | 8                                                    | R2 storage cap from the listed `refs/` objects, evicts older keys before a put |
| `REMOTE_MOCK_MBPS`                | 20                                                   | Mock R2 speed                                                                  |
| `REMOTE_REFRESH_DAYS`             | 25                                                   | Refresh before the R2 lifecycle rule                                           |
| `REMOTE_UNUSED_DAYS`              | 30                                                   | R2 retention after last use                                                    |
| `REQUEST_RESERVE_MB`              | 1                                                    | Space kept for the JSON body and prompt                                        |
| `RESTORE_COLOR_THUMB_PX`          | 64                                                   | Thumbnail side the colorize gray gate reads                                    |
| `RESTORE_DENOISE_MODEL_SIDE_PX`   | 256                                                  | Fixed NAFNet SIDD input side                                                   |
| `RESTORE_DENOISE_OVERLAP_PX`      | 16                                                   | Overlap between neighbouring denoise tiles                                     |
| `RESTORE_FACE_DETECT_MAX_SIDE_PX` | 1280                                                 | Long side cap for face detection                                               |
| `RESTORE_FACE_ERODE_PX`           | 8                                                    | Mask shrink radius before a face paste                                         |
| `RESTORE_FACE_FEATHER_PX`         | 12                                                   | Mask blur radius after the face shrink                                         |
| `RESTORE_FACE_MIN_PX`             | 32                                                   | Faces smaller than this side stay untouched                                    |
| `RESTORE_MODEL_SIDE_PX`           | 512                                                  | Side of the face restorer and colorizer crops                                  |
| `ROW_MIN_HEIGHT`                  | 280                                                  | Minimum list row height                                                        |
| `SEED_MAX`                        | 2147483647                                           | Maximum seed value                                                             |
| `SEGMENT_EMBEDDING_CACHE_BYTES`   | 134,217,728                                          | Image embeddings kept for repeated clicks, LRU by bytes                        |
| `SEGMENT_MODEL_SIDE_PX`           | 1024                                                 | SAM 2.1 tiny input side                                                        |
| `SHUTDOWN_DOWNLOAD_WAIT_MS`       | 630000                                               | Shutdown wait for a download                                                   |
| `SHUTDOWN_EXIT_DELAY_MS`          | 100                                                  | Delay between shutdown steps                                                   |
| `SHUTDOWN_IMAGE_WAIT_MS`          | 1220000                                              | Shutdown wait for every queued image record's waves                            |
| `SHUTDOWN_SEND_WAIT_MS`           | 305000                                               | Shutdown wait for an in-flight send (submit timeout plus margin)               |
| `SMOOTH_MOTION_HD_LONG_SIDE_PX`   | 1920                                                 | Long side above which in-betweens process at half size                         |
| `SMOOTH_MOTION_MAX_FPS`           | 120                                                  | Highest output frame rate a smooth motion row offers                           |
| `SMOOTH_MOTION_SCENE_CUT_LEVELS`  | 40                                                   | Mean gray level difference that starts a new scene                             |
| `SMOOTH_MOTION_THUMB_PX`          | 64                                                   | Thumbnail side the scene cut compares                                          |
| `SUBMIT_GRACE_MS`                 | 10000                                                | Cancel window before upload starts                                             |
| `SUBMIT_QUEUE_CONCURRENCY`        | 2                                                    | Records one submit queue runs at once                                          |
| `SUBMIT_YIELD_MS`                 | 50                                                   | Yield between submit queue steps                                               |
| `THUMBS_MAX_BYTES`                | 1073741824                                           | Thumb cache cap                                                                |
| `THUMBS_TARGET_BYTES`             | 838860800                                            | Thumb cache trim target                                                        |
| `THUMB_ENCODER_VERSION`           | 2                                                    | Thumb encoder version in the cache key                                         |
| `THUMB_MAX_BYTES`                 | 51200                                                | Largest generated WebP thumbnail, bytes                                        |
| `THUMB_TOUCH_MS`                  | 86400000                                             | Thumb mtime refresh interval                                                   |
| `THUMB_UNUSED_DAYS`               | 30                                                   | Thumb cache retention                                                          |
| `THUMB_WIDTH`                     | 320                                                  | Thumbnail width                                                                |
| `TOOL_LOCAL_PARALLEL`             | 1                                                    | Built-in tool jobs that run at once                                            |
| `TOOL_MEMORY_BUDGET_BYTES`        | 1073741824                                           | Most bytes one tool step may hold in memory before it spills to disk           |
| `TOOL_CANCEL_WAIT_MS`             | 10000                                                  | Longest a delete waits for a tool cancel acknowledgement and settlement     |
| `TOOL_RUN_POLL_MS`                | 750                                                  | Progress poll interval for one running tool                                    |
| `TOOL_OUTPUT_MIN_BYTES.image`     | 16                                                   | Smallest image file a tool run may store                                       |
| `TOOL_OUTPUT_MIN_BYTES.video`     | 1024                                                 | Smallest video file a tool run may store                                       |
| `TOOL_SEGMENT_TIMEOUT_MS`         | 2000                                                 | Longest synchronous click segmentation                                         |
| `VIDEO_FRAME_WINDOW`              | 8                                                    | Most decoded frames the main process keeps alive for one video tool            |
| `VIDEO_MAX_PIXELS`                | 268435456                                            | Largest output a video upscale may produce                                     |
| `VIDEO_RAW_BATCH_FRAMES`          | 4                                                    | Frames one raw matting batch carries                                           |
| `GRADE_VIDEO_WORKERS` | 3 | Worker threads that grade one video |
| `VIDEO_TOOL_MAX_FRAMES`           | 7200                                                 | Frames one video tool accepts                                                  |
| `UPDATE_CHECK_DELAY_MS`           | 15000                                                | Delay before the first automatic update check                                  |
| `UPDATE_CHECK_INTERVAL_MS`        | 43200000                                             | Automatic update check interval                                                |
| `UPLOAD_CLEANUP_MS`               | 3600000                                              | Age before stale temp files are deleted                                        |
| `UPSCALE_TILE_OVERLAP_PX`         | 32                                                   | Overlap between neighbouring upscale tiles                                     |
| `UPSCALE_TILE_PX`                 | 512                                                  | Upscale input tile side                                                        |
| `ZOOM_DEFAULT`                    | 5                                                    | Default zoom step                                                              |
| `ZOOM_MAX`                        | 5                                                    | Maximum zoom step                                                              |
| `ZOOM_MIN`                        | 0                                                    | Minimum zoom step                                                              |
| `ZOOM_STEPS`                      | 6                                                    | Number of zoom steps                                                           |
| `VIDEO_PRESETS`                   | see [presets/index.ts](../src/core/presets/index.ts) | Per-model duration, resolution, reference, prompt and size caps                |

The capped WebP encoder in `src/server/media/webp-cap.ts` encodes at quality 86, searches quality down to 50 at effort 4 with one final effort 6 encode, then scales the width by 15 percent up to three times, always at or under `THUMB_MAX_BYTES`.

`EXPORT_TOKEN_TTL_MS` guards the save-dialog path for `POST /api/generations/[id]/export` and `POST /api/images/[id]/outputs/[output-id]/export`.

## 12. Edge cases

| Case                                              | Behavior                                                               | Where                       |
| ------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------- |
| Upload deleted while used by a running generation | 409, record keeps the reference                                        | uploads DELETE route        |
| Upload deleted from a draft                       | Draft clears or shows missing on next validation                       | generator store, validation |
| Linked source moved                               | Upload marked `missing`, submit fails with `File missing`              | uploads repo, run-submit    |
| Reload before uploads load                        | Unknown ids kept, limits applied once kinds are known                  | `normalizeForPreset`        |
| Restart in grace                                  | Younger than a minute resumes, older becomes `cancelled`               | submit queue, reconcile     |
| Restart while uploading or sending                | Failed as interrupted, no automatic resend                             | reconcile                   |
| Restart with pending or in-progress job           | Polling resumes                                                        | poller boot                 |
| Restart after completed job before download       | File downloads again                                                   | poller, download queue      |
| Two servers on one data folder                    | Second exits with code 75                                              | instance lock               |
| Key removed during a running job                  | Poller stores an auth error on the card                                | poller                      |
| R2 object deleted outside the app                 | Next use uploads it again                                              | `ensureRemote`              |
| Same file in two generations                      | One upload, `putOnce` shares the object                                | remote inputs               |
| Output link expired before download               | Record becomes `expired`                                               | download queue              |
| Preferred desktop port busy                       | App picks a free port and saves it                                     | Tauri boot                  |
| Update install fails                              | Sidecar restarts and must report ready, one plain error reaches the UI | `updater.rs`                |
| Keychain prompt waiting                           | Desktop bridge times out after 60 s, Settings shows the wait           | bridge, Settings            |

## 13. Error handling

Routes throw `HttpError` with a status and a short message. `errorResponse` turns it into JSON. Validation errors use 400, bad session 401, foreign host or origin 403, missing record 404, conflicts 409, unsupported media 415, missing JSON 415. Unknown failures become a generic 500, and the detail goes to `logs/server.log` with the `[unplatform-ai]` prefix.

Job errors are stored on the record as `error`, never thrown to the UI after the request ended. Secrets and presigned URLs are never logged.

`core/provider-errors/` turns the stored text into a plain title and hint at render time. Each preset file exports its family `errors` rules under `src/core/presets/{video,image}/<family>/errors.ts`. Those rules run first, then app errors, then the provider HTTP codes. First match wins, specific codes before parent codes, and a family table never matches the other family. Raw text stays on the record, the failed card and status overlay show the plain text, and Details exposes the raw text with Copy. Records written before a table change pick up the new text without migration.

Custom adapter errors keep the raw `upai:<code>: <message>` line. `src/core/presets/custom/errors.ts` maps the code to a title and hint: unauthorized, forbidden, invalid_request, model_not_found, workflow_invalid, too_large, queue_full, job_failed, comfy_unavailable, config_invalid, timeout and endpoint_removed. The custom family never falls through to the OpenRouter rules.

## 14. Local tools

### Tool queue and runners

`tool-queue.ts` keeps one runner per record. A start ignores a record whose status is not in `TOOL_ACTIVE_STATUSES`, so a terminal record never restarts. Cancel aborts the controller and marks the record `cancelled`. Stop aborts every controller once. Boot calls `resumeTools`: a queued record starts, a saving record rechecks its files, a built-in running record restarts from zero because its worker died, and a custom running record resumes by `sessionId`. `completeSaving` fails a record whose output file is missing and completes it otherwise.

The built-in runner holds `TOOL_LOCAL_PARALLEL` = 1 through the `toolLocal` limiter. It sets `running`, calls the role runner, then sets `saving`, stores `outputs` and completes. A rejected runner stores `failed` with the message. The custom runner submits one upai/1 job, polls every 2 s, downloads the result from the endpoint origin and saves it as a new edit version.

### Tool source versions

Every run records the version it started from. An image panel sends the version as `source.outputId`, and `resolveSource` reads that completed version or falls back to the saved output. A video run sends `fromVersionId`, and `resolveToolSource` reads the explicit version, then the stack cover, then `source.outputId`, then the record output. An explicit version that the stack does not hold, or that is not `completed`, fails with 404 instead of falling back. A record without a stack runs on its own output. The mask editor stores the same version on its document, so a mask run branches from the version the editor opened, never the cover.

`readPlan` builds the run from the version it resolved: the tile plan for upscale, the frame plan for video, and the mode for smooth motion. A route never re-reads the cover on its own.

### Tool availability

`toolAvailability` reads the selected version, then returns `{ enabled, reason }` for all seven kinds. The output pixel cap and the result encoder side limit can disable an upscale scale, so any tool can repeat on the same version. A record without a stack returns every tool enabled, so the first run is not blocked while the stack loads.

| Kind                | Image | Video | Disabled when                                      |
| ------------------- | ----- | ----- | -------------------------------------------------- |
| `upscale`           | yes   | yes   | No scale fits the output pixel or encoder side cap |
| `remove_background` | yes   | yes   | Never, it can repeat                               |
| `clean_up`          | yes   | no    | Source over the Clean up pixel cap                 |
| `restore`           | yes   | no    | Never, it can repeat                               |
| `blur_background`   | yes   | no    | Never, it can repeat                               |
| `smooth_motion`     | no    | yes   | Never, it can repeat                               |
| `mask`              | yes   | no    | Never, it can repeat                               |

The upscale `scales` list keeps only the factors whose output pixels (`width * height * scale * scale`) fit `MAX_IMAGE_PIXELS` or `VIDEO_MAX_PIXELS` and whose output side fits the encoder limit. A blocked target reports `Result would be too large` when the pixel cap binds. A kind outside its media column stays in the list with `Not available for images` or `Not available for videos`. The server repeats the check in `assertToolAvailable`. A pixel overflow answers 400 with the same reason before any work. A forbidden tool answers 409. The stage, the card menu and the Tools pill all read this one table.

Clean up also checks the source pixels against `CLEAN_UP_MAX_SIZE` (5152x2880). A larger source reports `Clean up works up to 5152×2880. Use a smaller version.` in every menu and panel, and the preview route repeats the check with a 409 before the engine runs.

### ONNX workers

Every ONNX tool loads through `src/server/tools/onnx/model-pool.ts`, the only owner of workers and sessions. It keys entries by model id, keeps at most `MODEL_POOL_MAX` = 3, evicts the least recently used idle model when full or when `os.freemem()` cannot cover the model's `minFreeMemoryMb`, and unloads a model after `MODEL_POOL_IDLE_MS` = 300000 ms idle. A busy model is never evicted. `startWorker` in `src/server/tools/onnx/worker-core.mjs` opens the role's sessions, reuses them while the model list is unchanged, posts each reply with its transferable buffer and releases every session after `DEFAULT_IDLE_MS` = 300000 ms idle. A create or first-run failure retries once on CPU. Each role owns only `preprocess.mjs`: the input tensor, the message types and the result decode. Matting handles `describe` and `mask`, segment `encode` and `decode`, and upscale `run`. `session-worker.mjs` is a one-line `startWorker` call, and `session.mjs` holds the shared session options and `modelInputSize`.

### Model store and the download state machine

The view is `absent`, `downloading`, `verifying`, `installed` or `failed`. `queueModelDownload` returns at once and runs one download at a time through the `modelDownload` limiter. Before the first byte the server requires twice the total model bytes free on the models disk. Each file checks its pinned size, resumes a `.part` with a range request, streams through sha256, then renames the file into place. Cancel aborts the request and removes the part file. A failure stores a `kind` (`no-space`, `network`, `checksum`, `host` or `file`) and a plain message.

The download is skipped when every file already has its pinned size. Deleting a model removes its revision folder and returns the view to `absent`.

### Mask areas

The editor keeps one mask document, `MaskDocSchema` version 2, with a primary image id, a primary version id and up to `MASK_LIMIT` = 8 areas. An area is `rect` or `brush` and carries an id, a rect in image fractions, a mask PNG, the reference it is linked to (`refId`) and the version it was linked at (`refVersionId`). Chips are gone. Area order is the number on its badge, and `maskAreaNumber` returns that 1-based position.

A rect area rasterizes from `x`, `y`, `w`, `h`, a brush area keeps its PNG beside the stack. `maskHasContent` gates Apply, `combineMasks` takes the per-pixel maximum for the union, `maskUnionSources` splits a document into its rects and brush files, and `maskRefUsages` counts the areas per reference. Saving debounces for `MASK_SAVE_DEBOUNCE_MS` = 600 ms and writes each area mask as `<version>-mask-<n>.png`. Undo keeps `MASK_UNDO_STEPS` = 50 steps. A prompt box draft is app-owned PNGs under `STORAGE_ROOT/masks/<uuid>.png` and referenced by id, so a reload restores the pixels. A missing brush file drops that area on reload, and a missing primary image clears mask mode with a message.

`Apply` saves the set, hands it to the prompt box MASK ref and closes. The editor warns `Need at least one mask` and keeps `Apply` disabled until a mask has pixels. Mask refs live only while the prompt box holds a MASK card, so adding refs without a primary image does nothing. `mask_apply` (Run with) composes the mask into a new version with the mask as alpha, writes the PNG and its mask beside the stack, makes the new version the cover and refreshes the record summary.

The toolbar offers segment, brush, erase and hand. Hand pans the canvas without painting. Refine grows, shrinks or feathers every mask by `MASK_GROW_STEP_PX` = 2 and `MASK_FEATHER_STEP_PX` = 4 per click. The stage clips at a fixed 16 px inset with `rounded-2xl` at every zoom, and the zoom floor is `MIN_SCALE` = 0.8.

The brush paints on a display-size canvas during the stroke, with dabs every quarter of the radius and the stamp capped at 512 screen px. At stroke end the stroke path goes to the mask worker, which rasterizes it into the full-resolution mask before the canvas swaps and redraws.

Click segmentation returns a mask from SAM 2.1. `MASK_SEGMENT_DRAG_PX` = 4 separates a click from a box drag, and `TOOL_SEGMENT_TIMEOUT_MS` = 2 s caps one synchronous run. `SEGMENT_EMBEDDING_CACHE_BYTES` = 128 MB (134,217,728 bytes) keeps repeated clicks on one file fast and evicts the least recently used image, and both sessions unload after `MODEL_POOL_IDLE_MS` = 5 min.

### Mask drag payload

A picker tile or a saved output drags as `application/x-upai-media`. The JSON is `{ kind: 'upload', uploadId }` or `{ kind: 'output', recordId, outputId }`, parsed by `MediaDragPayloadSchema`. Any other drag reads as null. The drag copies (`effectAllowed = 'copy'`). While a media drag hovers the stage a square ghost follows the pointer. A drop over an area links that reference to it. A drop on empty canvas creates a rect area at the pointer, sized from the reference aspect, and links it. A drop whose file cannot be resolved warns and adds nothing.

### Window and editor drop targets

`carriesMedia` is the one drag gate: a drag is media when its types include `Files` or `application/x-upai-media`. Everything else is ignored, so a text or link drag never lights a target.

Outside an editor, `WindowDropOverlay` covers the window while a media drag is active and names what the drop adds. Inside the mask editor, the editor reports `isEditorOpen` and its own drag state through `useEditorDragStore`, which hides the window overlay. The editor canvas and the references area each use `useEditorDropTarget`: `dragover` calls `preventDefault` only for a media drag, `dragleave` clears the highlight, and `drop` clears it after the handler runs. The references area links a dropped picture to the area under the pointer. The canvas adds a rect area at the pointer. A drag that leaves the window or an `Escape` clears both highlights.

In the desktop shell, file drops arrive through the webview and never reach the page handlers, so the drop handlers reset the overlay but do not read the files. The browser build reads the files from `dataTransfer` and adds them to the picker.

### Mask-guided edits

`maskTransportFor` picks the highest-fidelity transport the preset supports. Native masks win when the preset declares them.

| Transport      | Picked when                                                                              | Sent                                                                               | Result          |
| -------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | --------------- |
| `native-areas` | The preset takes masks with prompts and `maskMax` covers the area count                  | One mask PNG per area                                                              | Edits each area |
| `native-union` | The preset takes masks without per-area prompts, or there are more areas than mask slots | Areas merged by the per-pixel maximum                                              | Edits the union |
| `guide`        | The preset has no mask field                                                             | A guide image in one reference slot right after the source, plus a numbered prompt | Edits the guide |

Every result is composited back through the final mask. `Simple` returns the 0.6.0 composite and never changes pixels outside the mask. Every run first builds the 0.6.0 composite. A guide run takes the blurred colour difference between the model and the source above the local noise floor, unions it with the painted area, matches the model colour to the source ring around the area, and builds the final alpha from that region: the final feather width (`MASK_COMPOSITE_FEATHER_PX` = 3 minimum, one percent of the short side clamped to 3..12 px) ramps outward when the model drew past the area, and inward by the wider safe margin when the change stays inside. A plane run feathers the union of the requested masks by the larger of the requested feather and the final feather width. The composite then blends the model through that mask with `blendPyramid`. `Simple` returns that result unchanged. `Natural` (the default) adds a border seam: `mixMaskBorderSeam` solves a minimum-cost graph cut inside the border band over a colour plus gradient difference map between the source and the aligned model, keeps mismatched structure on the source side, and feathers the model weight along that seam. `maskBorderBandPx` uses `MASK_BAND.ratio` = 3% of the alpha support short side, at least `MASK_BAND.minPx` = 16, capped by the safe margin. A Natural guide run then spreads the light: `spreadLight` fits an edge-aware weighted guided filter of the model minus the source measured outside the painted mask on cells of the short side / `MASK_LIGHT.cell` = 360 px. New objects, strong detail and large colour changes are down-weighted (`MASK_LIGHT.object` = 100, `MASK_LIGHT.hf` = 14). Detail fades inside the region edge over `MASK_LIGHT.ramp` = 0.028 of the short side, at least the border band, with `MASK_LIGHT.close` = 0.011 closing gaps, `MASK_LIGHT.window` = 0.055 setting the filter window, `MASK_LIGHT.eps` = 0.0025 steadying the fit and `MASK_LIGHT.dead` = 1.5 dropping corrections below the deadzone. Light fades outside the mask up to `MASK_LIGHT.reach` = 0.18 of the short side, never over `MASK_LIGHT.reachMask` = 0.55 of the mask short side. A 90th percentile light level outside the mask below `MASK_LIGHT.gate` = 6 returns the old composite (`Light: unchanged`), otherwise the spill applies (`Light: spread`). The spread runs after `mixMaskBorderSeam` and before ring repair, keeps transparent pixels transparent, and pixels within reach may differ from the source. A guide run sends the clean source as image 1 and the full-brightness source as image 2 with each area outlined in red (0.5% of the short side, at least 3 px), tinted red at 15% inside and numbered at 8% of the short side. The source card gets the composited version plus the raw model output as an indented, always-visible child row under it. The generated card shows the composited image. The result detail line reports Edge, Blend, Align, Color, Seam and the optional Dof, Tone, Light and Repair steps: new runs emit `Edge: feather`, `Blend: border mix` for Natural or `Blend: feather` for Simple, `Color: matched` or `Color: not matched`, `Seam: structure` for Natural or `Seam: skipped` for Simple, and `Light: spread` or `Light: unchanged` for Natural (Simple omits `Light`); older stored reports keep their legacy tokens. The Round 54/55 matting edge replacement, Poisson seam solve, grain and sharpness matching are removed. A last-resort ring repair checks the Natural seam after the light spill and, above `MASK_RING_REPAIR.threshold` = 0.25 mean Lab gradient excess in a 5 px edge ring, runs Clean up (LaMa) on that ring with a 2 px feather when the model is installed. A seam below the threshold, a missing model or an engine failure leaves the blend unchanged. Reports append `Repair: lama` or `Repair: skipped (reason)` only when the seam crossed the threshold.

A mask run resolves the exact source version stored on the tool record, so the result branches from the version the editor opened, never the record cover. `attach` writes the mask refs to that version, falling back to its parent and then the root.

The primary image comes from the shared picker with `single: true`, which caps the upload tab at one file and turns off multi-select.

### Clean up

Clean up is a crop, an inpaint and a paste. `cleanUpBbox` takes the integer box around the painted pixels and rejects an empty mask. `cleanUpCrop` makes a square centered on that box with a side of `max(512, longest * 1.6)`, then shifts the square inward near an edge instead of shrinking it. When the side is larger than the short image side, the crop is the whole image padded to a square by replicating the edge pixels, so the model always receives a square at its input size.

`cropSquare` builds the RGB square and `cropMaskSquare` builds its mask, with zero in the padding. The engine returns a filled square, and `composeResult` pastes it back only through the painted alpha, grown and feathered by `CLEAN_UP_PASTE_FEATHER_PX` = 3. Pixels outside the stroke keep the source value. The Fast engine is MI-GAN 512, the Quality engine is LaMa, and a custom ComfyUI engine runs the same crop-and-paste path with the mask uploaded to the job.

### Blur background

`resolveDepth` gets a normalized depth map from Depth Anything V3 Small, the only depth model, cached for 10 minutes per source file. The pack must be installed, otherwise Blur background is disabled with its reason. The focus point is the 90th depth percentile. For each pixel `d = |depth - focus|` and `step = smoothstep(0.05, 0.5, d)`, so the subject stays sharp and the radius grows with distance from it. The cap is `maxRadius = strength / 100 * 0.02 * longSide`, meaning 2% of the long side at strength 100.

Six blur copies are rendered once, and each pixel mixes the two nearest copies by its radius. The source alpha is kept. The preview renders at `BLUR_PREVIEW_MAX_SIDE_PX` = 1024 and the full run pastes the blurred pixels under the original subject, so edges do not halo.

### Restore

Restore is three independent rows, each its own version and its own model.

- Faces detects with YuNet at up to `RESTORE_FACE_DETECT_MAX_SIDE_PX` = 1280 and skips a face under `RESTORE_FACE_MIN_PX` = 32. Each face is cropped to `RESTORE_MODEL_SIDE_PX` = 512, aligned to the FFHQ template, restored by GFPGAN, and pasted back through a mask shrunk by `RESTORE_FACE_ERODE_PX` = 8 and feathered by `RESTORE_FACE_FEATHER_PX` = 12. A run that finds no face adds no version and reports `No faces found`.
- Denoise is the SIDD NAFNet row. It runs NAFNet at its fixed `RESTORE_DENOISE_MODEL_SIDE_PX` = 256 input in 512 px tiles with a 32 px overlap, and the row appears only while NAFNet SIDD is installed.
- Colorize is DDColor. It reads a 64 px thumbnail and enables only when the mean channel spread is under `RESTORE_COLOR_LEVELS` = 2, which reads as gray. A colored source shows `The image already has color`.

### Grade

People see it as **Adjust**. The code, its files and its stored settings say grade.

The engine is plain `.mjs` in `src/server/tools/grade/engine`. `scripts/copy-grade-engine.mjs` copies it to `public/grade`, so the preview worker in the browser and the render child run the same files, and a test fails when the copies differ. Grade opens as a second mode of the item viewer (`HistoryModalBody`, `GradeView`).

The tool record keeps only `{ strength }` as inputs. The full settings live in `grades/<version-id>.json` and saved looks in `grade-looks/<uuid>.json`, because an older app drops unknown stack fields and deletes unknown files beside a stack.

A grade has two parts. Colors fit into a 33-step color table and are mixed by `strength`. Film and lens effects (`GRADE_EFFECT_IDS`) change more than one pixel and are scaled by `effects`. Grain, dust, shake and flicker depend only on the film frame, 24 per second (`film-time.ts`), so every render of the same moment is the same.

The Timeline shows the same grades. A clip with colors only gets the table, in the preview shader and as a `.cube` file for ffmpeg. A clip with film or lens effects is rendered by the engine itself before ffmpeg sees it (`graded-sources.ts`), so an export looks like the Grade tool. The live preview draws those effects on the graphics chip (`film-pass.ts`, `film-shader.ts`) with the formulas of the engine. Change both together. The browser test `timeline/grade-film` compares the two pictures.

### Video edits

An edit is a generation with the tab `edit` and an `editSource` upload. When that clip links to a History video, the record carries `attachedTo` and never becomes a card. `saveEditResult` copies the finished file into the source's edit stack before the record is saved as completed, and skips it when a version already names the run, so a restart adds no second version. If the source is gone, `attachedTo` is dropped and the result stands as its own item. `GET /api/generations?attached=1` lists running and failed edits for the source card.

### Smooth motion

RIFE adds frames between the existing ones. `MODE_RULES` sets the factor and the output rate: `2x` and `4x` multiply the frame rate and keep the audio, `slow` keeps the source rate with two frames per source frame, so the clip gets twice as long and the audio is dropped. `smoothModeOptions` disables a row whose output rate passes `SMOOTH_MOTION_MAX_FPS` = 120 and gives the reason.

`timestepsFor` asks for the middle point in `2x` and `slow`, and for 0.25, 0.5 and 0.75 in `4x`. `isSceneCut` compares 64 px gray thumbnails and repeats the first frame across a cut instead of blending it, so a cut stays a cut. Above `SMOOTH_MOTION_HD_LONG_SIDE_PX` = 1920 the in-betweens run at half size and are scaled back, which keeps memory bounded. Both sessions unload after `MODEL_POOL_IDLE_MS` = 5 min.
