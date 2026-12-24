# Decisions

## 2026-12-23 - Natural mask edits spread light beyond the mask and keep detail at the edge

Decision: `Natural` keeps the 0.6.0 composite and border seam, then `spreadLight` fits an edge-aware weighted guided filter of the model minus the source measured outside the painted mask on `MASK_LIGHT.cell` = 360 px short-side cells. Detail fades inside the region edge over `MASK_LIGHT.ramp` = 0.028 of the short side, at least the border band, while light fades outside the mask up to `MASK_LIGHT.reach` = 0.18 of the short side, never over `MASK_LIGHT.reachMask` = 0.55 of the mask short side. New objects, strong detail and large colour changes are down-weighted (`MASK_LIGHT.object` = 100, `MASK_LIGHT.hf` = 14). A 90th percentile light level outside the mask below `MASK_LIGHT.gate` = 6 returns the old composite (`Light: unchanged`), otherwise the spill applies (`Light: spread`); reports include the optional Light token and Simple omits it. Simple returns the 0.6.0 composite exactly with no pixel changed outside the mask, and native transports and plane runs are unchanged.

Why: the region border band covers only 3% of the short side at the edge, cutting light change (a highlight or shadow cast by the edit) exactly where it needs to fall off gradually, while structural detail must stop close to the mask so it does not smear. Light and detail need different distances, and the gate on measured outside light keeps photos with no light spill untouched.

Rejected: extending the border band (moves detail as far as light and changes the edge), spreading every change without a gate (leaks texture and new objects), a per-pixel blend without down-weighting new objects or strong detail, and applying the spread to Simple or native masks (changes the 0.6.0 bytes users can choose).

## 2026-12-21 - Linux GPU engine packs use the official ONNX Runtime CUDA 12 archive in a runtime overlay

Decision: `ENGINE_PACKS` pins `onnxruntime-cuda` to the official GitHub release asset `https://github.com/microsoft/onnxruntime/releases/download/v1.31.1/onnxruntime-linux-x64-gpu_cuda12-1.31.1.tgz` with 450,233,079 bytes and sha256 `57cd51f677eca19a269cdba31b0c16c15d73a8feea41f170aa8b750447ab1f70`. Downloads resume on `engines/.cache`, verify the pinned byte count and hash, extract only `libonnxruntime_providers_cuda.so` and `libonnxruntime_providers_shared.so` from the nested archive paths to `engines/onnxruntime-cuda/1.31.1/` with mode 0755, write `.pack.json`, and rename the temp folder into place atomically. The manifest version must equal the shipped `onnxruntime-node` version (`1.31.1`); another version is not usable.

Why this archive and not the NuGet package: `onnxruntime-node` 1.31.1's install script uses NuGet `Microsoft.ML.OnnxRuntime.Gpu.Linux` 1.31.1 (244,926,281 bytes, SHA-512 `iB4gKnPUwfeJN01l5Yeuz40Uy1IM/8v1pj/DTrvslbqYNsMEBhw4Mp8LcJgDAGo7zkLlkSFqgJCV9zWXkMgdjQ==`, no SHA-256 published and no size or hash check in the install script). The GitHub release publishes a real SHA-256 and byte count we can verify locally. The tradeoff is a different package size and URL (450,233,079 bytes vs 244,926,281 bytes; CUDA 13 archive 244,573,709 bytes, sha256 `b2146862e691f7e338f5aff9c7a9a5567c2ca57cf01442a1adb3a13bf62d9095`, is not used). Both archives ship the two provider libraries the legacy CUDA provider needs.

Why a runtime overlay: in ONNX Runtime 1.31.1 the legacy CUDA provider loads `GetRuntimePath() + "libonnxruntime_providers_cuda.so"` and `libonnxruntime_providers_shared.so`, where `GetRuntimePath()` is the `dladdr` folder of `libonnxruntime.so` (the binding has `$ORIGIN/` rpath, as ONNX Runtime documents libs beside `libonnxruntime.so`). `onnxruntime-node` exposes no provider path option. The server therefore builds `runtime/onnxruntime/1.31.1/` with copied JS package parts, the common package, hardlinked or copied `onnxruntime_binding.node` and `libonnxruntime.so.1`, and symlinks to the two provider libs in the pack. The engine child imports that overlay through `UNPLATFORM_ORT_MODULE`; the installed app package stays read-only. The overlay stays under `STORAGE_ROOT/runtime`, separate from the pack bytes that Storage > Engines counts.

Decision: the CUDA device chain on Linux x64 is NVIDIA driver (`/proc/driver/nvidia` or `nvidia-smi`), CUDA 12 (`libcudart.so.12`, `libcublas.so.12`, `libcublasLt.so.12` from `ldconfig -p` or known dirs), cuDNN 9 (`libcudnn.so.9`), the matching installed pack, then a benchmark. The benchmark creates the overlay module, runs one tiny generated ONNX Identity model with `executionProviders: ['cuda', 'cpu']`, and measures elapsed ms. Results cache for `ENGINE_PROBE_CACHE_MS` = 10 s and invalidate on pack install or delete. The device row is disabled with `Not available on this computer` when the driver is missing; other stages show `CUDA 12 not found`, `cuDNN 9 not found`, `GPU pack not installed (Download)` or `GPU benchmark failed`. A saved explicit `cuda` setting fails engine start with that reason instead of silently using CPU; Auto falls back to CPU when the chain is not ready.

Runtime loading on Linux was checked against the ORT 1.31.1 source and the downloaded package layout, not compiled or run on a Linux NVIDIA host in this workspace. TensorRT was skipped: it is another provider library and another download, not part of the CUDA pack this item ships. Linux NVIDIA users still install the NVIDIA driver, CUDA 12 runtime libraries and cuDNN 9 themselves, then download the pack in Settings > Engine. `scripts/engines-bench.mjs` stays the existing CLI bench; the device benchmark lives in the server for the probe.

Rejected: copying provider libs into the app package (breaks read-only packaged installs and is lost on updates), downloading the NuGet archive without a SHA-256, extracting the whole archive, and silently switching an explicit GPU setting to CPU.

## 2026-12-21 - Mask blending restores the 0.6.0 composite and adds a border mix for Natural

Decision: `compositeMaskResult` always builds the 0.6.0 composite first: `blendPyramid` over the guide change-aware region or plane feathered alpha, with the guide colour match. `Simple` returns that result unchanged. `Natural` (the default) runs `mixMaskBorder` over the inward border band of the final alpha: `maskBorderBandPx` uses `MASK_BAND.ratio` = 3% of the alpha support short side, at least `MASK_BAND.minPx` = 16, capped by the safe margin, and a smoothstep weight mixes the source back into the composite inside that band only. New reports emit `Edge: feather`, `Blend: border mix` (Natural) or `Blend: feather` (Simple), `Color: matched` / `not matched` and `Seam: skipped`; stored legacy reports still render their old tokens. The Round 54/55 matting edge replacement, Poisson seam solve, grain and sharpness matching and LaMa ring repair are removed.

Why: Round 54/55 changed the mask edges away from the 0.6.0 result. Users wanted smoother edges without a new pipeline, so Simple reproduces the 0.6.0 bytes exactly and Natural adds only a 3% border mix rooted in the alpha region.

Rejected: keeping the extra pipeline behind Natural (slower, changed 0.6.0 output and needed extra models), a wider or image-wide blend (changes interior pixels the model did not touch).

## 2026-12-21 - Learned prices are stamped with the provider lines they came from

Decision: every quote computes `rateStampOf` over the sorted provider billing lines, and records store the optional additive `cost.rateStamp`. Exact-line quotes always use live lines, including mask runs, and the mask pricing blacklist is removed. Learned totals apply only to approximate formulas, only while the stored stamp matches the current lines; legacy approximate records without a stamp keep learning, while stamped approximate records require a match. The estimate API strips the stamp.

Why: a real-key FLUX 3.1 Image high 1K mask run charged the live output line (0.0225 USD) while the old mask quote lost the exact price, and stale learned prices hid live rate changes.

Rejected: keeping a per-preset mask blacklist (dead code once exact lines cover masks), and using a learned value without a fingerprint of the live lines.

## 2026-12-21 - Key storage probes silently and offers a local file on every OS

Decision: before reading keys, the system backend probes names only (`has-access`, `needs-access`, `no-keys`, `no-secure-store`, `failed`). `needs-access` shows the explain modal (Continue, Not now, Use a file instead). Unowned keys show Restore or Not now and keep `restoreAvailable` so Settings > Keys offers Restore keys until keys are restored or saved. `failed` sets `denied` and `loadError` and Settings shows the denied panel with Try again and Use a file instead. On Linux with no Secret Service the server selects the file backend with `requiresFileConsent`; saving waits for Save to file or Cancel, and Cancel never writes. Settings > Keys chooses `system` or `file` on every OS. The file is `~/.unplatform-ai/secrets.json`, mode 0600 on macOS and Linux and current-user ACL on Windows. `switchSecretStorage` runs under the `secrets` lock, verifies the target, deletes the source, and restores both sides on failure before persisting the choice.

Why: macOS prompts had no explanation before the OS dialog, keychain denial left key fields stuck, and users needed a fallback that does not depend on a keyring. README `#where-your-keys-are-stored` and in-app copy share the same facts.

Rejected: silently accepting keychain denial or falling back to a file, hiding the file path and its read warning, and moving keys without verification and rollback.

## 2026-12-15 - Engine work runs below normal with one shared thread cap

Decision: `ENGINE_THREAD_CAP = 4` in `src/server/tools/onnx/execution-providers.mjs` caps ONNX intra-op threads, engine sharp concurrency, server sharp concurrency and ffmpeg `-threads`. On POSIX `spawnEngine` starts Node through `nice -n <PRIORITY_BELOW_NORMAL>`, and every engine entry imports `early-priority.mjs` before tool or ONNX modules so the main thread is niced before worker threads exist. On Windows `spawnEngine` lowers the process priority class to `BELOW_NORMAL` right after spawn. `E2E=1 E2E_ENGINE_PRIORITY=normal` skips both. ffmpeg follows the same spawn plan and lowers process priority on Windows or when the wrapper is missing. The server keeps normal priority on every OS during local tool runs. Server sharp stays at the shared cap.

Why: Linux nice is per thread. `os.setPriority(child.pid)` after `fork` lowered only the main engine thread, so ONNX, sharp and ffmpeg threads could keep nice 0 and starve WebKitGTK on the same cores. Starting the child through nice makes every later thread inherit the lowered value, because a new thread copies the creating thread's nice. The early module covers a missing `nice` binary and the source metadata child. Server sharp stays in the main process at the shared cap. The server itself stays at normal priority so it keeps answering UI API and media requests. Lowering the main process on macOS and Windows or other server threads on Linux starved the test worker and caused the Windows image-tool-no-temp 20 s timeout. Overlapping tool runs also save and restore one global priority out of order, which can leave the server below normal after both finish.

Rejected: lowering the server process or its background threads during local tool work, because it deprioritizes UI API responses, starves the test worker on Windows, and a restore from overlapping runs can stick. Also rejected: setting priority once after fork, because Linux would leave ONNX and sharp threads at normal.

## 2026-12-15 - Live progress updates the feed at most four times a second

Decision: `syncLiveProgress` applies the first percent immediately and batches later updates on a `LIVE_PROGRESS_INTERVAL_MS` = 250 ms timer, so subscribers see at most four updates per second. The trailing update always flushes the latest percent. `pollChangesPages` skips the history `mutate` when a poll only moved progress, and `useToolRunStore.update` keeps the version when a polled tool record is identical, so the feed does not re-render for unchanged polls either.

Why: the e2e time scale polls history about twelve times a second and the tool run poll fires four times a second. Each live percent change or identical tool poll caused a React root commit during a mock tool run at 1440, peaking above the four per second budget before the throttle.

Rejected: lowering `HISTORY_POLL_MS` for every build, which would delay real status changes.

## 2026-12-12 - Only a proven native mask input becomes the API transport

Decision: `MaskTransport` adds `api` for a preset whose provider takes a real mask or edit input the app can send. No shipped family is switched to it. OpenAI, Gemini, Flux and Seedream presets stay on `guide` because their recorded docs (read 2026-11-02) list no native mask field, the checked-in catalog fixture shows no mask parameter, and the live catalog read `GET https://openrouter.ai/api/v1/images/models` was blocked in the sandbox with HTTP 403. A preset gets `maskTransport: 'api'` only with a provider doc link or a real-key run in the commit.

Why: guessing a mask field sends a request the provider rejects. The `api` value exists so the research has somewhere to land once it is proven. The custom pack keeps its `native-areas` and `native-union` transports.

Rejected: switching a family on the model card name alone, which is not evidence of a mask input.

## 2026-12-07 - Clean up caps the source at the measured 5152x2880

Decision: `CLEAN_UP_MAX_SIZE` is `5152x2880`, the size the user verified, and Clean up caps the source at its product, `14837760` pixels. A larger source disables Clean up with `Clean up works up to 5152×2880. Use a smaller version.`

Why: the quality engine (lama-fp32) peaked at 1953 MB child RSS on a 5152x2880 image, inside its 2048 MB model budget. A 10304x5760 source is four times the pixels and would pass that budget. The mask now travels as a raw upload, so the JSON cap is no longer the failing limit.

Rejected: keeping the 16384 px square decode cap as the only bound, which lets a source the engine cannot hold through the route.

## 2026-11-07 - upai/1 is vendored, not generated

Decision: `docs/protocol/upai-1` holds the spec, schemas and fixtures from `unplatform-ai-provider-node` at commit `c47b0b35`, recorded in `SOURCE`. The copy includes the optional `prompt.reference_label` capability. A drift test pins both the `SOURCE` file and the fixtures.

Why: the adapter, the pack and the tests need one wire contract, and a moving external repo would make the fixtures disagree.

## 2026-11-07 - Provider kinds and instances

Decision: `PROVIDER_KIND_IDS` is `openrouter` and `custom`. A custom endpoint is an instance of the `custom` kind with its own id and badge. A record stores `provider` plus `source` with `kind`, `instanceId`, `badge`, `presetTitle`, `workflowName`, `endpointLabel` and `local`. A new provider kind adds an id and an adapter, and no record change.

Why: one record shape serves both kinds, and history keeps its labels after an endpoint is deleted.

## 2026-11-07 - Endpoints are one JSON file with a badge counter

Decision: `data/endpoints.json` holds `endpoints` and `badgeCounter`. Badges are `CU<n>`, allocated under the endpoints lock. The counter never goes back, so a deleted number is not reused. Bearer tokens live in one `CUSTOM_ENDPOINT_TOKENS` secret map keyed by endpoint id.

Why: the list is small and a single file keeps the save atomic. One token map means one secret write per save.

## 2026-11-07 - No SQLite, facets come from the record stores

Decision: history facets are built from the in-memory `json-dir-store` records, updated on the store `onChange` hook and re-aggregated on the next read. There is no database.

Why: the repos already hold every record in memory, and a second index on disk would need its own recovery and migration.

Rejected: SQLite and a per-file facet cache.

## 2026-11-07 - A workflow rename creates a new custom model id

Decision: the wire model id is `<workflow-slug>.<model-id>`. Renaming a workflow in ComfyUI changes its slug and creates a new id. Old history keeps the `presetSnapshot` title, workflow name and badge from submit time.

Why: the pack identifies models by workflow file name, and history must stay readable after the rename.

## 2026-11-07 - Local zero price hides the price

Decision: `showPrice` hides a price when the source is local and the amount is zero. An API model at zero still shows `$0.00`. A custom record writes `actualUsd` from its resolved price, so credits count it as known.

Why: a local run costs nothing, and a hidden zero reads better than a dollar sign. Writing zero keeps the unknown count honest.

## 2026-11-07 - Deleting an endpoint is allowed with running jobs

Decision: Settings warns when an endpoint with running jobs is deleted, and the save proceeds. Video jobs fail with `upai:endpoint_removed` and the card says "This endpoint was removed." No cancel call is sent to ComfyUI.

Why: the user owns the endpoint and the warning names the cost. A cancel call to a removed endpoint would fail anyway.

## 2026-11-07 - Custom submits limit per endpoint instance

Decision: custom submits use one queue per pack instance, keyed by `instanceId`. The limit is the smallest fresh `max_running` from health, default 1. Two endpoints that report the same `instance_id` share one queue and one limit.

A submit slot is held until ComfyUI returns the job id. Video, image and tool requests share it through `submitCustomJob`, the only place that creates a custom job. Image runs hold a second slot of their own until the images are saved. A reported limit expires after `ENDPOINT_CAPACITY_MAX_AGE_MS`, and an expired limit counts as 1.

Why: one ComfyUI install runs one set of jobs, and two badges for the same install must not double the load.

## 2026-11-07 - Custom fetch pins the endpoint origin

Decision: `customRequest` rebuilds the URL from the endpoint origin plus `/upai`, refuses a different origin, sets `redirect: 'manual'` and rejects every 3xx. `safeFetchProviderUrl` stays on the OpenRouter path.

Why: an endpoint URL comes from the user, so a redirect or an absolute path must not move a request to another host.

## 2026-11-07 - Quit guard keeps ComfyUI video jobs

Decision: a running custom video job keeps the quit guard visible but is not waited on. ComfyUI keeps the job and the app resumes polling on the next start. A running custom image job is cancelled at shutdown.

Why: a video job lives on ComfyUI and survives the app. An image job lives in the app's process, so it cannot resume.

## 2026-11-07 - Preset snapshot is loose

Decision: `presetSnapshot` stores only `id`, `title`, `family`, because custom presets have no zod schema. `source` covers display labels, badge and workflow name.

Why: snapshotting a runtime preset cannot be strict, and the fields history needs already live in `source`.

## 2026-11-07 - Image Stop is not in history

Decision: 0.5.0 has no Stop for a running custom image job in history, because an image record has no job reference. Stop in ComfyUI is available for a running video, whose record stores the job id.

Why: adding a job id to image records is a bigger data change than the release needs, and a Stop button that cannot find its job would be worse than none.

## 2026-11-04 - Animations ignore the OS reduced-motion setting (owner decision, 0.4.0)

Decision: no `prefers-reduced-motion`, `motion-reduce:` or `motion-safe:` variant in `src`. The grace pill fade, the status glow and the workspace transitions run the same for every user. `prefers-reduced-transparency` still applies.

Why: the owner wants the animation on every machine, and the app has no motion that blocks reading or input.

Rejected: honoring the OS setting, which removed the glow and froze the grace fade.

## 2026-11-03 - Status labels describe the work, not the internal stage

Decision: one help table in `src/core/status-help.ts` owns the labels. Video `pending` shows Processing, image `saving` shows Generating, and the old `in_queue` key is gone. The README status table, pill, tooltip, notifications, window title and quit dialog use the same labels.

Why: `image-run` set a record to `saving` before the provider call, so the tile said Downloading while the model was still generating. OpenRouter also kept videos in `pending` for most of a run, so In queue right after Generate read wrong.

Rejected: a label map per view, and exposing internal stage names to users.

## 2026-11-03 - One picker card size, the image picker matches its prompt bar

Decision: `PICKER_TILE_PX` is 120.5 px, computed once from the 560 px video panel: the panel width minus its border and padding, the grid padding and three gaps, divided by four. The video picker keeps `DOCKED_PANEL_WIDTH` (560) and four columns. The image picker passes `width: 'anchor'`: the panel width equals the prompt bar rect, clamped to `innerWidth - 2 * DOCKED_PANEL_EDGE_GAP`, centered on the bar. Every picker grid uses `repeat(auto-fill, PICKER_TILE_PX)` with centered content, and `pickerColumns` derives the row size for windowing from the measured width.

Why: a fixed 4-column grid in two widths gave different card sizes in each tab. One card size keeps tiles equal while the wider image bar fits more columns.

Rejected: a fixed width for both pickers, and a per-tab column count.

## 2026-11-02 - Node and ffmpeg stay in the bundle, only the server is packed

Decision: `unplatform-ai-server` (Node) and `ffmpeg` stay Tauri sidecars on every platform, and only the Next server is packed as `Resources/server.tar.zst`. `tauri.conf.json` lists both in `bundle.externalBin`; no platform config empties it. The extracted runtime folder holds the server alone, and `server.build-id` is `.next/BUILD_ID` only.

Why: packing the runtime shrank the app but grew the install, because the extracted copy carried the packed binaries too. Sidecars stay in the signed bundle, and the mutable Next cache still writes into a copy without them. Measured macOS arm64 on 2026-11-02:

| Part              |       Bytes |   MiB |
| ----------------- | ----------: | ----: |
| App bundle        |  86,530,330 |  82.5 |
| Extracted runtime |  46,187,444 |  44.0 |
| Install total     | 132,717,774 | 126.6 |
| DMG               |  35,749,578 |  34.1 |
| `server.tar.zst`  |  11,699,059 |  11.2 |

Rejected: packing Node and ffmpeg into the archive. The app fell to 41,535,312 bytes, the server archive to 30,037,317 bytes and the DMG to 36,368,174 bytes, but the extracted runtime carried a second copy of both binaries, so the installed layout was no smaller.

## 2026-10-31 - 0.4.0 ships only in jefoce/unplatform-ai

Decision: 0.4.0 is a fresh install in `jefoce/unplatform-ai`. A 0.3.x install moves through the 0.3.2 bridge in the old repository. 0.4.0 carries no migration.

Why: the repository rename changes the update endpoint. The old repository publishes 0.3.2 with the new endpoint, so 0.3.1 or older updates once through the bridge and then updates normally from the new repository. 0.4.0 does not read or move data from an older install.

Rejected: shipping a migration in 0.4.0 for an endpoint change. An installed app cannot learn the new endpoint from a release it cannot reach.

## 2026-10-28 - R2 cap reads the bucket listing under a lock

Decision: `makeRoom` counts the listed `refs/` objects when the store can list, and falls back to the tracked upload sizes. It shares one `remoteCap` lock with the put. The sweep also deletes untracked `refs/` objects older than `REMOTE_LINK_TTL_SEC`.

Why: upload records can go missing while their objects stay in the bucket. The listing keeps the cap true, and the lock keeps two puts from both passing it.

Rejected: trusting only the upload records, which misses orphaned objects.

## 2026-10-28 - R2 bucket is dedicated to one computer and has a lifecycle backstop

Decision: one computer uses the R2 bucket, and the bucket holds only this app's objects. The guide asks the user to add a lifecycle rule that deletes `refs/` objects after 30 days. The app never sets the rule, because its token usually has object permissions only.

Why: the cap and the cleanup only know this computer's records. Another computer's objects look unreferenced, so each side deletes the other's unused objects and uploads them again on the next use. The app stays correct, only traffic and storage churn is wasted. Files outside `refs/` never get deleted and count against the 10 GB free tier. The app cleans up only while it runs, so the rule is a backstop when it is never opened again.

Rejected: sharing a bucket between computers or with other files, and an app-managed lifecycle rule that needs bucket administration permissions.

## 2026-10-27 - Live picker selection and docked panel

Decision: the picker has no Add confirm step and no local selection. Toggle mode adds or removes through the opener. Folder files link on click and match an attached upload by `target`. The panel docks beside the references or frames box, fixed height, vertically centered, and closes on any click outside that box. A request carries an `openerKey`: the same key keeps the open request, a different key replaces it.

Why: a click on a file should show its real state immediately, and reference order and limits already live in the generator store.

Rejected: local multi-select plus Add (two sources of truth), anchoring to the clicked tile (a second opener could not replace the request), anchoring to the whole generator panel (a click anywhere in the panel would have to stay open).

## 2026-10-26 - Workflow logic lives in scripts and composite actions

Decision: `.github/scripts` holds the bash and Node logic, each script taking arguments instead of `${{ }}`. `.github/actions` holds the three repeated step groups: setup-pnpm, sidecar-restore and sidecar-publish. Workflow files keep the job graph and pass inputs.

Why: the logic is testable (`tests/ci-scripts.test.ts`), linted by shellcheck and actionlint, and exists once. The GHCR pull, push, sources tag and setup steps had four or five copies each.

Rejected: a reusable workflow per sidecar. The matrix plus the build differences (ffmpeg, Node Unix, Node Windows) made a shared workflow harder to read than a composite action plus the job step.

## 2026-10-25 - Every arrow function has a block body

Decision: `arrow-body-style` is `['error', 'always']` in `src` and `tests`. Every arrow uses braces and an explicit `return`, including one-line `map`, `filter` and `catch` callbacks.

Why: one shape everywhere. A block body reads top to bottom, and the writer never picks between an expression and a block. Prettier owns the layout.

Rejected: expression bodies for one-line callbacks, and a length or comment exception.

## 2026-10-25 - A function used by one hook is written inline

Decision: `local/inline-hook-callbacks` flags a `const` function used once by one hook. Moving a function that captures nothing to module level, and keeping the name when it is used twice, are conventions. Hook results stay objects (`deletion.run`), not tuples.

Why: one name per action. A separate action, a `run` alias and a handler make the reader connect three names. `const deletion = useAsyncAction(async () => { ... })` keeps the action at the call site and drops the indirection.

Rejected: a named constant next to every hook call, and tuple results from hooks.

## 2026-10-25 - `try` and `catch` stay native

Decision: no `Result<T>` type and no `attempt` helper. Errors are caught with `try` and `catch`, ignored with `.catch(() => null)` when the value is not needed, and branched on with the typed error classes (`ProviderError`, `HttpError`, `ApiError`).

Why: `T | Error` cannot separate a success from an error value, and a duck-typed `isError` reads ordinary objects as errors. `attempt` returns non-`Error` throws as success, forces `any` in its signature and hides which call failed.

Revisit: only when a flow chains several fallible steps that each need their own message. Then use a discriminated union built from named interfaces, `{ ok: true, value } | { ok: false, error }`, not `T | Error`.

Rejected: `Result<T>`, `isError`, `attempt` and a wrapper that converts every throw into a value.

## 2026-10-25 - Linux turns blur off

Decision: `layout.tsx` sets `data-os='linux'` before first paint from the user agent. `globals.css` removes `backdrop-filter` from every `backdrop-blur` element under that attribute, raises the glass token to a solid color, and offers a `linux:` background for translucent surfaces. A surface that needs blur to read gets that background.

Why: WebKitGTK parses `backdrop-filter`, so an `@supports not` fallback never fires, then renders the blur wrong or not at all depending on GPU, compositing mode and version. Popovers at 75% opacity over content ghost, and low-alpha chips disappear. Detecting the platform once beats a feature query that lies.

Rejected: an `@supports not (backdrop-filter: blur(1px))` fallback, a user-agent hack per component, and a runtime class toggle.

## 2026-10-25 - Ternaries carry one direct choice

Decision: a ternary is allowed only as `const name = test ? a : b`. The test is one direct check, branches are plain values. Components are never rendered through a ternary, use `&&`, an early return or a component variable (`const Icon = isOn ? A : B`). `TERNARY_SELECTORS` enforces the rule in `src`, tests stay exempt.

Why: a JSX or call branch hides a second code path inside an expression, and the selector keeps each choice named.

Rejected: nested ternaries, ternary JSX and ternary branches that compute.

## 2026-10-25 - Callback props keep their name

Decision: a callback prop passed down stays `props.onAction` at the use site. A function created in the component and passed to an `on*` prop is named `handle<Action>`. An existing function (setter, store action, `props.onX`, an import) is passed directly. A callback is destructured only when every use sits inside a hook callback, where `props.onX()` would make `props` the dependency. A store selection is named after the action (`clearSelection`) and passed directly.

Why: renamed aliases add a second name for one function, and the destructuring exception stays limited to the dependency-array case.

Rejected: `const handleClose = props.onClose`, destructuring renames and handler names on store actions.

## 2026-10-25 - `jsx-no-bind` off

Decision: `react/jsx-no-bind` is off. `INLINE_FUNCTION_SELECTORS` bans arrow and function values in JSX attributes, and a plain `const handleX = () => ...` is the default.

Why: `jsx-no-bind` also reported a named handler declared in the component, which forced `useCallback` on every handler. The selector covers the inline case without forcing memoization.

Rejected: `jsx-no-bind` with `allowArrowFunctions`, and `useCallback` as the only way to pass a handler.

## 2026-10-25 - `Branded` ids deferred

Decision: id types stay plain strings for now. Adopt a `Branded` type with the next data-model change.

Why: upload, generation and folder ids are uuid strings, so branding would catch mix-ups, but it touches every id in schemas, repos, `lib/api`, stores and tests. That is a big diff with no bug on record.

Rejected: branding now, and a partial brand on one id family.

## 2026-10-25 - Composition root in `server/boot.ts`

Decision: `bootServer()` acquires the instance lock, starts secrets without blocking, wires the submit queue and job events, starts the poller and parent watch, then checks ffmpeg. `instrumentation.ts` only guards the runtime and calls it.

Why: one ordered startup path, and no side effects at module load in jobs.

Rejected: side-effect imports and dynamic imports scattered through server modules.

## 2026-10-25 - Services layer

Decision: `src/server/services` orchestrates adapters, repos, media and sync for routes and jobs. It holds `credits`, `connection-test`, `create-generation`, `estimate-generation`, `image-create`, `image-actions`, `endpoint-overview`, `endpoint-save`, `endpoint-tokens` and `history-facets`. Catalog, upload, remote and health helpers live in `src/server/catalog`, `src/server/uploads`, `src/server/remote` and `src/server/health`.

Why: routes stay thin, jobs keep one dependency direction, and provider and storage adapters never import services.

Rejected: route handlers reaching into provider or storage internals.

## 2026-10-25 - Provider bindings

Decision: a preset holds `bindings` in priority order. Each binding has `provider`, `modelId`, `pricing` and `transport`. The first binding whose provider is configured wins. The record stores the chosen provider and model id at submit time.

Why: route-specific data leaves the model definition, and several providers can serve one catalog.

Rejected: one OpenRouter id and pricing table on the preset.

## 2026-10-25 - Availability-only runtime catalog

Decision: `/api/models` uses live provider data only for availability and pricing. Presets stay the source of durations, resolutions, references and limits.

Why: feature code reads presets synchronously, so live capability narrowing would push async state through the store. Drift is caught offline by `tests/catalog-live.test.ts`.

Rejected: runtime capability narrowing from provider model lists.

## 2026-10-25 - No cross-provider fallback after a failure

Decision: a failed submit or poll never retries on another binding. A new generation is the only way to switch providers.

Why: a failed submit can still be billed, so a silent retry on another provider can bill twice.

Rejected: automatic fallback across provider bindings.

## 2026-10-25 - Flat types with named parts

Decision: every object type is one level. Nested shapes become named interfaces, owner-prefixed when the part belongs to one owner (`RecordJob`, `RecordOutput`), and shared names when the shape repeats (`PixelSize`, `FrameSlots`). No inline `z.object` inside another schema.

Why: named parts are readable, reusable and testable. `no-restricted-syntax` enforces the rule in `src`, tests stay exempt.

Rejected: inline object literals for parameter bags, return types and nested schema fields.

## 2026-10-25 - Stored data schemas without version fields

Decision: files on disk parse through `src/core/schemas` with `safeParse`. Stored JSON changes are additive, new fields are optional or have a zod default. No version fields today. A file without a version is version 1, the first breaking change adds `schemaVersion: 2` and a migration next to the schema. An invalid file is skipped and logged, never thrown.

Why: every change on the horizon is additive, and a version added later costs nothing. Older files keep parsing and users move forward.

Rejected: `JSON.parse(text) as T` and silent casts. A version field before the first breaking change.

## 2026-10-25 - Updates run in Rust

Decision: the Tauri shell checks for, downloads and installs updates with `tauri-plugin-updater`. The webview calls five commands: `update_info`, `update_check`, `update_install`, `update_set_auto` and `update_open_release`.

Why: the webview never gets the updater permission or the signing key. The shell stops the Node server before it replaces the app, so no job writes into a bundle that is being swapped. Every download is checked against the public key embedded in `tauri.conf.json`, and the `latest` endpoint skips drafts and prereleases until they are published.

Rejected: an in-page updater (needs the webview permission and a server stop from the wrong side), and manual downloads for every release.

## 2026-10-25 - R2 storage cap of 8 GB with eviction

Decision: `REMOTE_MAX_GB` is 8. A put that would pass the cap first removes the oldest keys whose `lastUsedAt` is past the 2 hour link TTL, then fails with `RemoteCapError` when nothing evictable frees enough room.

Why: Cloudflare has no hard spend cap and needs a card. Tracking the app's own objects keeps usage under the free 10 GB.

Rejected: listing the bucket to measure usage, and a lock per put. Two parallel uploads may both pass, and the 2 GB headroom covers that.

Superseded in 0.3.1 for the listing and lock parts, see 2026-10-28 - R2 cap reads the bucket listing under a lock.

## 2026-10-25 - User guides in `docs/user`, linked from Settings

Decision: setup guides for OpenRouter and Cloudflare R2 live in `docs/user`, one file per service. Settings links the exact guide page and the README links the same files.

Why: the README stays short, the guides carry screenshots, and the app sends the reader to the page they need.

Rejected: one long setup section in the README, and help text in the app that duplicates the guides.

## 2026-10-25 - Shared unions from const arrays, no `enum`

Decision: a string union that is validated, iterated, stored or sent over HTTP or IPC comes from one `as const` array. The type is `(typeof LIST)[number]` and schemas use `z.enum(LIST)`.

Why: one list feeds the type, zod and loops, and nothing is emitted at runtime.

Rejected: a TS `enum`, which adds runtime code and uses nominal strings, and a second list for zod.

## 2026-10-25 - Runtime copy stamped by build id

Decision: the shell stages the bundled server into a per-version runtime dir once. A `.upai-build` stamp holds the bundled build id, and a runtime copy whose stamp differs is replaced.

Why: a same-version rebuild served a stale frontend before the stamp.

Rejected: copying the server on every launch, and trusting the version folder alone.

## 2026-10-23 - Server-owned price estimate

Decision: estimate is a price-only server route. `buildPriceInputSchema` has presetId, tab, audio, duration, aspectRatio, resolution, frames, references. Client sends no prompt or seed. SWR key uses those fields, disables focus and stale revalidation, keeps previous data. Spinner covers only the debounce and first key fetch. Create keeps full validation. Actual `usage.cost` wins.

Why: one formula, no client drift, estimate cannot fail on prompt, active count or R2.

Rejected: client-side total. A server-only estimate after submit with no pre-submit price.

## 2026-10-23 - Reference video billed as input seconds

Decision: `referenceVideoFactor` is 1 for Wan and Seedance. Billed seconds = output plus reference video seconds. Reference image and audio are free.

Measured: Wan 3.0, 5 s 480p plus 2 s reference, estimate 0.2975, actual 0.2975. Seedance 2.0, 4 s 480p plus 2 s reference, estimate 0.2479, actual 0.3041 because of an unmodeled token floor. Prime and Seedance 2.5 unverified.

Why: provider docs bill input plus output.

Rejected: factor 0 for Seedance. `video_tokens_with_video_input` is a lower per-token rate, not a replacement for input tokens.

## 2026-10-23 - Folder picker links only on Add

Decision: multi-select folder clicks only toggle a ring. Preview uses a read-only `PreviewItem` with `previewRef`, no upload record. Add links and commits. Single-select links immediately because there is no Add button.

Superseded in 0.3.0, see 2026-10-27 - Live picker selection and docked panel.

Why: browsing must not create uploads.

Rejected: link on click and clean up on cancel.

## 2026-10-23 - R2 status waits for secrets

Decision: `/api/remote/status` awaits `secretsReady()` before `getRemoteStore()`. Client status is undefined while loading and validation warns only on false.

Why: the packaged keychain bridge can answer after the first status request, and caching null produced a stale R2 warning.

Rejected: focus revalidation and polling.

## 2026-10-23 - Integer duration ranges

Decision: preset options are quick picks. Any integer in range is allowed. Wan 3.0 and Prime 2-30 with total input plus output at most 30 s. Seedance 2.0 4-15. Seedance 2.5 4-30. Reference limit stays strict, so 15.02 s is rejected. Cards show exact two-decimal durations.

Why: provider docs and OpenRouter `supported_durations` list every integer, so no `durationMode` field is justified.

Rejected: fixed option enums.

## 2026-10-22 - Custom small-ICU Node

Decision: build Node 24.22.1 from pinned source with `small-icu`, no npm and no corepack.

Why: the custom binary is 65.0 MiB against 116.9 MiB for official Node 24.22.1, saving 51.9 MiB per app, measured 2026-10-22. The macOS build targets `minos` 13.0.

Rejected: the official binary, which is much larger and carries npm and corepack.

## 2026-10-22 - GHCR sidecar storage

Decision: publish sidecars as public GHCR packages keyed by a hash of `scripts/<name>`, the target triple, the runner image and the ffmpeg profile.

Why: Actions cache is ref-scoped, so a tag run misses artifacts built on another ref. GHCR tags are shared by every run.

Rejected: the Actions cache as the source of truth for sidecars.

## 2026-10-22 - Releases branch, squash merge, deferred tag

Decision: work on version branch `X.Y.Z`, open a pull request titled `Unplatform AI X.Y.Z`, squash merge into `releases`, and let the workflow tag `vX.Y.Z` only after every job passes.

Why: a tag created before the builds would point at a commit whose release never finished, and the tag job needs the draft assets.

Rejected: tagging before the builds complete.

## 2026-10-22 - Linux-only secrets file fallback

Decision: the file secrets backend exists only on Linux. On macOS and Windows an unavailable keychain is an error and generation stays disabled. `UPAI_SECRETS_BACKEND=file` is a development-only override outside production.

Why: the file fallback is protected by permissions alone, which is weaker than the keychain and only needed on Linux boxes without a keyring service.

Rejected: a cross-platform file fallback.

## 2026-10-22 - Smoke answers the secrets bridge

Decision: the smoke test answers `@@upai-secrets` in memory (`getAll`, `get`, `set`, `remove`) instead of forcing the file backend.

Why: it exercises the real bridge path without adding a production bypass, and the file backend stays Linux only.

Rejected: overriding the backend to `file` in smoke.

## 2026-10-22 - Whole native package staging

Decision: copy the `@img` and `@napi-rs` packages whole into the staged tree, and on macOS ad-hoc sign every Mach-O under the staged server.

Why: Next traces sharp's `.node` but not the Windows libvips DLLs beside it, so pruning per file breaks Windows. Foreign or linker signatures on staged binaries trigger a second Gatekeeper prompt.

Rejected: pruning native packages to the traced entry files.

## 2026-10-22 - Node 24 LTS

Node 24.22.1 used. Node 24 is maintenance LTS since 20 October 2026 and supported to 30 April 2028. Node 22 leaves maintenance LTS on 30 April 2027. Node 26 becomes LTS on 28 October 2026, move to it in a later minor a few months into its LTS.

## 2026-10-22 - 120 Hz page rendering

Decision: after the window is built, turn off WebKit's `PreferPageRenderingUpdatesNear60FPSEnabled` feature through the private `WKPreferences` selectors `_features` and `_setEnabled:forFeature:`.

Why: WKWebView caps page rendering near 60 fps on ProMotion displays. The private API lifts the cap, so scrolling and video playback use the full display refresh rate.

Rejected: leaving the cap at 60 fps. Not App Store safe because it uses private API. Direct distribution only. Each selector is checked with `respondsToSelector:` and the call is wrapped in `catch_unwind`, so a future macOS without the API stays at 60 fps.

## 2026-10-21 - Tauri shell with a Node sidecar

Decision: the desktop app is a Tauri shell that spawns the existing Next.js server as a Node sidecar.

Why: the UI, routes and jobs already exist and run on Node. Tauri gives a small native shell, dialogs, notifications and keychain access without reimplementing the app.

Rejected: a full Rust rewrite, and Electron (larger runtime and a second browser stack).

## 2026-10-21 - Browser and desktop modes

Decision: the same server runs in browser mode for development and desktop mode for users.

Why: development stays fast with hot reload and no packaging, while users get a native window, keychain and no terminal.

Rejected: desktop only (slow iteration), browser only (no keychain or native dialogs).

## 2026-10-21 - Fixed desktop port

Decision: the desktop server uses 47821 by default, saved in `desktop.json`. A busy port falls back to a free one and is saved.

Why: a predictable origin keeps the session URL, navigation guard and dev tooling predictable.

Rejected: a random port every launch.

## 2026-10-21 - Secrets stay on the server, bridge in desktop

Decision: keys are read and written only by the server. In desktop mode the server asks the Rust shell over stdin/stdout instead of calling the keychain itself.

Why: the webview never receives keys. Moving keychain calls to the signed app avoids a second Dock icon and stops a waiting prompt from freezing the Node event loop.

Rejected: keychain access from the webview, and direct Node keychain access in desktop mode.

## 2026-10-21 - Positional prompt slots

Decision: prompts store `@Image N`, `@Video N` and `@Audio N`, numbered by reference order per kind.

Why: readable, editable, and stable when a reference is inserted earlier. Loose forms convert on submit.

Rejected: storage ids inside the prompt (unreadable and tied to file records).

## 2026-10-21 - R2 content addressing

Decision: remote objects use `refs/<sha256><ext>`, with `putOnce` for de-duplication.

Why: the same file used twice shares one object, keys are stable across renames, and an existing object can be reused instead of re-uploaded.

Rejected: per-upload keys (duplicates, stale objects on retry).

## 2026-10-21 - Source-map pruning and the hoisted linker

Decision: stage the server without `.map` files, and use `nodeLinker: hoisted` for pnpm.

Why: maps are useless in the packaged app and cost size. Native modules (`sharp`, `@napi-rs/keyring`) must resolve from the staged tree, the hoisted linker makes that check deterministic.

Rejected: shipping source maps, and npm-style per-package resolution that hides native modules inside `.pnpm`.

## 2026-10-21 - dnd-kit for reference reordering

Decision: `@dnd-kit/*` is installed and used to reorder references.

Why: accessible keyboard and pointer sorting without hand-rolled drag math.

Rejected: custom pointer handlers and HTML5 drag events.

## 2026-10-21 - Own GPL ffmpeg build

Decision: build ffmpeg from pinned sources with the repo profiles, CI builds each target, and the three verified source archives are attached to every release.

Why: `ffmpeg-static` ships `--enable-nonfree` components, so it cannot be redistributed. The own build stays GPL-only and passes `verify.sh`.

Rejected: `ffmpeg-static` for releases, and any build with `--enable-nonfree`.

## 2026-10-21 - sharp stays

Decision: keep sharp for image work.

Why: ffmpeg does not cover mozjpeg, the alpha check, ICC conversion or EXIF rotation.

Rejected: replacing sharp with the ffmpeg sidecar.

## 2026-10-21 - One file per model

Decision: one file per model under `src/core/presets/<family>/`, with shared settings in `family.ts`.

Why: a model's limits and prices stay in one place, and the contract test can check them. No code outside `src/core/presets` branches on a preset id, slug or family.

Rejected: a central switch over preset ids and per-model conditionals in features.

## 2026-10-21 - Base64 images for every preset

Decision: send base64 images for all four presets. Real runs on 2026-10-21 proved every preset accepts them.

Why: base64 works without R2, and the URL transport stays an optional path for video and audio.

Rejected: requiring R2 for image references.

## 2026-10-21 - Seedance content policy

Decision: Seedance blocks realistic faces. The error text says so when it happens, and the hint points at "another model" without naming one.

Why: the provider rejects those references, so the app should explain the rejection and offer a way out that keeps models independent.

Rejected: retrying the same references on Seedance.

## 2026-10-21 - 4K reference ladder

Decision: reference images use a 4096 px ladder, one step per request, under the 64 MB request budget.

Why: the provider limit and the app's own request cap stay in one plan, so validation can reject an oversized request before submit.

Rejected: upscaling every reference to 4K.

## 2026-10-21 - Raw provider errors, translated at render

Decision: store provider error text raw on the record and translate it at render time in `core/provider-errors.ts`.

Why: the raw text stays available for Details and Copy, and table fixes apply to older records without a migration.

Rejected: rewriting stored errors at write time.

## 2026-10-20 - Mock mode default

.env.local sets OPENROUTER_MOCK=1 so development jobs do not call the API or incur cost.

## 2026-10-20 - OpenRouter request shapes

Docs confirmed frame*images with image_url and frame_type, input_references as a type union, optional prompt with frames, GET jobs without progress or timestamps, relative polling_url, and pricing SKU keys of the form duration_seconds*<resolution>.

## 2026-10-20 - Mock timeline

Mock jobs stay pending for 3 seconds, then in_progress for 6 seconds, and the mock video is generated locally.

## 2026-10-20 - wan-3.0 reference kinds

Docs describe input_references for wan-3.0 as images only, but the app still allows video and audio references per user decision and surfaces provider errors.

## 2026-10-20 - History text mode filter

The text-only mode tab is a client-side post-filter over loaded records. Prompt search is applied server-side with the other filters.

## 2026-10-20 - Add as reference

Add-as-reference downloads the mp4 in the browser and uploads a copy through the existing uploads route, so no new API route was added.

## 2026-10-20 - Seed Randomize

The Randomize button picks a fixed random number while the Random switch stays off. Toggle the switch for server-random seeds.

## 2026-10-20 - Request size guard

The total request size check runs before the generation record is written.

## 2026-10-20 - Mock content fallback

After a restart, mock content uses record.input as the fallback source for dimensions and duration.

## 2026-10-20 - Browse errors

Directory browse failures throw typed BrowseError values with status 400 for invalid input and 404 for missing paths.

## 2026-10-20 - Follow-up fixes

- Tab normalization runs `inputForSubmit` on submit and server side, and history thumbs render only the record's tab.
- Boot reconcile no longer expires by age. A job expires only on OpenRouter expired, 404, or a passed `expires_at`.
- Local API guard requires matching Host, Origin, Sec-Fetch-Site and a JSON content type, or answers 403/415.
- Model picker options come from `VIDEO_PRESETS`, and prices use live SKU rates with a saved fallback.
- Price shows in the Resolution popover, the model picker and the Generate button. Discounted prices show the struck list price and the percent off.
- Adding a video reference clamps duration to the preset combined input plus output limit, with a toast.
- Known literal labels in stored or pasted prompts become mention chips.
- Picker thumb URLs carry a file stamp version so replaced uploads refetch their thumb.
- Upload delete removes the file and every generation link that references it.
- Global CSS removes focus outlines. Keyboard state relies on hover/focus styling instead.
- Credits hint says "management key" instead of the env var name so no OPENROUTER string ships in the client bundle.

## 2026-10-20 - History zoom proportions

History zoom uses the supplied sizes as proportions of the row width, measured at a 1518px reference row. List media is 16:9, details fills the remaining width, and rows keep the same height as the media. Grid keeps a fixed column count per step and scales tile width without rewrapping.

| Slider | List video        | List details | Grid tile |
| ------ | ----------------- | ------------ | --------- |
| 1      | 604px (604x340)   | 902px        | 172px x 8 |
| 2      | 710px (710x399)   | 796px        | 200px x 7 |
| 3      | 830px (830x467)   | 840px        | 252px x 6 |
| 4      | 980px (980x551)   | 524px        | 286px x 5 |
| 5      | 1132px (1132x637) | 374px        | 362px x 4 |
| 6      | 1270x714px        | 240w x 714h  | 486px x 3 |

Slider 3 totals 830 + 840 = 1670px, more than the 1518px reference. Media keeps the 830px share and details takes the remainder so the row never overflows.

The details panel stops shrinking at 240px wide and 280px tall. Below that the media box caps at the remaining row width and stays 16:9, so narrow windows keep the same layout without horizontal overflow. Media aligns to the top when it is shorter than the details panel.

## 2026-11-18 - Export temp cleanup

The only delete outside `STORAGE_ROOT` is the export temp file. Export cleanup removes only a regular file in the target folder named `<target>.tmp-<uuid v4>`. A directory or a loose `.tmp-` name stays.

Why: the export folder belongs to the user. A loose prefix match could delete a file the user named `clip.mp4.tmp-notes`. The uuid suffix is the exact shape the export writer creates. Two exports to one base name serialize per target path, so one cleanup never removes the other's live temp.

## 2026-11-19 - ONNX runtime verified per target, models downloaded on demand

Decision: `onnxruntime-node` 1.31.1 is a dependency and `prepare-desktop` stages its native binaries for the target. Model files are never shipped in the installer. On first use of a tool, the app downloads that tool's models into the app data folder and reuses them. The execution provider is chosen per tool and target, following the policy below.

Why: the runtime now fits every desktop target and staging the addon is small. The matting memory measurement still decides which model is allowed, not whether the runtime ships.

Run matrix, measured on 2026-11-19 with `onnxruntime-node` 1.31.1. Each target created a session and ran the dev probe in `scripts/onnx-probe.mjs`, which builds its model in memory and needs no network.

| Target      | Execution providers exercised |
| ----------- | ----------------------------- |
| macOS arm64 | CoreML, CPU                   |
| Windows x64 | DirectML                      |
| Linux x64   | CPU                           |

CoreML compiles the model on the first session and takes 4 to 6 s. Later sessions reuse the compiled model, so the first inference of a tool waits once.

### Execution provider policy

| Tool                        | macOS                             | Windows  | Linux                             |
| --------------------------- | --------------------------------- | -------- | --------------------------------- |
| Real-ESRGAN                 | CPU, arena and memory pattern off | DirectML | CPU, arena and memory pattern off |
| Matting                     | CPU                               | DirectML | CPU                               |
| SAM 2.1 encoder and decoder | CPU                               | DirectML | CPU                               |

Real-ESRGAN on CoreML peaks at 19.2 GB with no speed gain over CPU, so macOS uses CPU. The SAM 2.1 decoder on CoreML fails when `input_boxes` is the zero-element tensor `[1,0,4]`, so SAM stays on CPU except on Windows.

### Model measurements

Every number below is measured, macOS 15.7.9 arm64, 16 logical CPUs, Node 24.22.1, `onnxruntime-node` 1.31.1, synthetic 1024x1024 RGB float32 input. No number here is an estimate.

| Model                                                   |       Weights |   Peak RSS |             Time |
| ------------------------------------------------------- | ------------: | ---------: | ---------------: |
| Real-ESRGAN general x4v3, CPU, 1024 to 4096 single pass |   4,866,417 B |    1966 MB |          1861 ms |
| Real-ESRGAN general x4v3, CoreML                        |   4,866,417 B |    19.2 GB | no gain over CPU |
| BiRefNet_lite fp32, best CPU session option             | 224,005,088 B |  10,474 MB |            5.6 s |
| SAM 2.1 tiny encoder, CPU                               |      134.4 MB | 2.1-2.3 GB |       380-620 ms |

Real-ESRGAN general x4v3 (`CoderViking/realesr-general-x4v3-onnx`, opset 17, input `[1,3,H,W]` dynamic, output `[1,3,4H,4W]`) peaks at 1966 MB with defaults. Arena and memory pattern off drop it to 1093 MB at about 3x the time. Tiles of 544 px at 512 stride cover the full 1024 input with a 32 px overlap cropped, peak 770-809 MB, whole run 5.1-9.3 s. CoreML raises the peak to 19.2 GB without a speed gain, which is why the policy keeps CPU on macOS.

BiRefNet_lite (`onnx-community/BiRefNet_lite-ONNX`, fp32 224,005,088 B, fp16 114,538,221 B, fixed 1024x1024 input, output `[1,1,1024,1024]` float32) never went below 10.5 GB. Peak stayed between 10.5 and 14.7 GB across every CPU session option tried: fp16 weights, arena off, memory pattern off, sequential execution mode, graph optimization disabled and basic, `intraOpNumThreads` 1, 2 and 4. The best run is 10,474 MB and 5.6 s. fp16 weights do not lower the peak because the graph boundary stays fp32. Verdict: BiRefNet_lite at this size is not a candidate for the CPU path. A move of the same runtime into Rust would not fix it, because `ort` runs the same ORT CPU kernels.

SAM 2.1 tiny (`onnx-community/sam2.1-hiera-tiny-ONNX`) splits into an encoder of 134.4 MB with external data and a decoder of 21.2 MB. The encoder returns `image_embeddings` at `[1,32,256,256]`, `[1,64,128,128]` and `[1,256,64,64]` in 380-620 ms, peak 2.1-2.3 GB. The decoder takes `input_points` `[1,1,1,2]`, `input_labels` `[1,1,1]` int64, `input_boxes` `[1,0,4]` and the three maps, and returns `iou_scores` `[1,1,3]`, `pred_masks` `[1,1,3,256,256]` logits and `object_score_logits` `[1,1,1]` in 9-12 ms. On CoreML the decoder rejects the zero-element `input_boxes` tensor before it runs, so SAM uses CPU everywhere except DirectML on Windows.

### Staging

| Item                                                                    |               Size |
| ----------------------------------------------------------------------- | -----------------: |
| `libonnxruntime.1.31.1.dylib`, darwin-arm64                             |            45.3 MB |
| `onnxruntime_binding.node`                                              |             342 KB |
| Staged darwin-arm64 tree, before and after dropping the duplicate dylib | 93.4 MB to 47.2 MB |
| win32-x64 addon with `DirectML.dll` and `dxcompiler.dll`                |            68.6 MB |
| linux-x64 addon                                                         |            48.1 MB |

`pnpm` unpacks the versioned dylib symlink as a second full copy. `prepare-desktop` drops the versioned file when the unversioned alias exists with the same size, because the binding loads the unversioned name. Next traces the `.node` binding but not the library beside it, so `prepare-desktop` copies the runtime into every staged `onnxruntime-node-*` folder under `.next/node_modules`.

Not tested: downloads, cache eviction and tool wiring, because no tool ships in this step. The probe is dev-only and the server never imports it.

Rejected: fp16 BiRefNet weights and a Rust port of the same runtime as ways to lower the peak. Both are ruled out by the measurement above.

Consequence: the installer carries the runtime addon only. Each tool downloads its models on first use, so a new model or weight change does not need a new installer.

## 2026-11-20 - Tools download their models into the app data folder

Decision: the installer carries the ONNX runtime and no weights. The first use of a tool downloads its pinned files under `$STORAGE_ROOT/models/<id>/<revision>/`, default `~/.unplatform-ai/models`, and reuses them.

Why: the three packs total 336,630,196 B measured from the pinned files. Real-ESRGAN is 4,866,417 B, RMBG-1.4 is 176,153,355 B and the SAM encoder plus decoder is 155,610,424 B. A model change then ships as a manifest change instead of a new installer.

Rejected: bundling the packs in every installer. Every user pays the size and a weight update needs a new build.

Peaks and per-target runtime sizes are in the 2026-11-19 entry. The manifest is `src/core/models/builtin-models.ts`.

## 2026-11-20 - RMBG-1.4 is the matting model despite its license

Decision: `briaai/RMBG-1.4` is the built-in matting model. The app is free and open source, so the non-commercial license fits. The download row shows the license id and links to the agreement before the download starts.

Why: it runs at a 943 MB peak on CPU, measured 2026-11-19, and fits the 1536 MB floor. BiRefNet_lite was rejected by the 2026-11-19 peak measurement, not by its license.

Rejected: a permissive matting model that needs more memory than the app allows.

## 2026-11-20 - Glass defaults to Full with the probe as the guard

Decision: `DEFAULT_GLASS_LEVEL` is `full`. `full` is offered on macOS and Windows only. Linux offers `light` and `off` and clamps a stored `full` to `light`.

Why: Full is the intended look and the measured frame cost stays inside the budget. Light keeps a tint with no blur. The probe drops a slow session to Light after `FALLBACK_PROBE_MS` = 2 s when the p95 is above `FALLBACK_P95_MS` = 25 ms, and keeps the stored choice for the next run. Linux skips Full in the picker instead of rendering a blur that is known to break.

Rejected: Light by default. It hides the glass system and made Full a setting nobody found.

## 2026-11-20 - Version stacks live in `edits/` and the record keeps a summary

Decision: each edited record has `edits/<record-id>/stack.json` and one file per version plus its masks. The record stores only `edits`: `count`, `coverId` and `hasAlpha`.

Why: a long chain would grow every record read in the feed, and a cover change or a rename would rewrite the record on every step. The feed only needs the cover, the count and whether alpha exists. Writes run under the record lock and versions are immutable files.

Rejected: keeping the whole tree on the record, which makes the feed parse every version and risks a torn write on two updates.

## 2026-11-20 - The segment decoder stays off CoreML

Decision: SAM 2.1 runs both sessions on CPU on macOS and Linux, and on DirectML on Windows.

Why: CoreML rejects the decoder graph because `input_boxes` can hold zero elements in a point-only prompt, so the session cannot build and every click fails. The CPU encoder still meets the 2 s click budget at a 1024 px side. The matting models stay on CPU on macOS because their CoreML builds were never measured.

Rejected: a CoreML decoder with a dummy box, which changes the prompt and the mask.

## 2026-11-21 - Matting reads its input size from the session

Decision: the matting worker reads the input tensor shape from the ONNX session at load. A fixed height and width is letterboxed from the source. A symbolic height or width uses `MATTING_DYNAMIC_SIDE_PX` = 1024. The engine crops the padded area and resizes the mask back to the source size.

Why: u2net takes a fixed `[1,3,320,320]` input and ISNet a fixed `[1,3,1024,1024]`. The old engine always padded to 1024, so u2net failed with a dimension mismatch.

Also on 2026-11-21: CoreML cannot build the u2net graph (`model_builder.cc:1129 SaveModel Saving the CoreML model failed`). Every worker creates its session with the preferred provider list and falls back to CPU once, on a create failure or a first-run failure. The worker logs one line with the model id and the provider that failed, and reports the provider it actually used. Matting, upscale and the SAM encoder share that path.

## 2026-11-22 - The brush paints at display size and commits once

Decision: the live stroke draws dabs on a display-size canvas. At stroke end the stroke path goes to the mask worker, which rasterizes it into the full-resolution mask once before the display canvas redraws.

Why: a full-size raster on every pointer move drops frames on large images and misses dabs between frames. A display-size stroke keeps the pointer at frame rate, and the worker keeps the commit off the UI thread. Dabs land every quarter of the radius and the screen stamp caps at 512 px.

Rejected: repainting the full mask on every move, which stutters and leaves the mask behind the pointer.

## 2026-11-22 - Models without native masks get a guide image and a composite

Decision: a preset that cannot take a mask field gets two reference images. Image 1 is the clean source. Image 2 is the source at full brightness with each area outlined in red (0.5% of the short side, at least 3 px), tinted red at 15% inside and numbered. The prompt says to change only inside the red-outlined area N, fit the change fully inside the outline, keep everything outside unchanged and never draw the outline, tint or numbers. After the model returns, the server colour-matches its output to the base using pixels outside the dilated areas, keeps the connected difference blobs that touch the dilated area, unions them with the area and feathers the result by 2% of the short side (at least 8 px) before the paste.

Why: most chat-style image models have no mask input. The guide plus composite gives the same change-only-here control with one extra reference slot. The guide keeps the source colours, so the model does not paint a dimmed or prefilled image. The change-aware region keeps an object the model drew across the box edge whole. Pixels outside the final composite mask equal the base exactly.

Rejected: dimming the source and prefilling the areas, which the measured runs did not need. Sending the bare mask, which the model ignores, and letting the model return the whole image redrawn.

## 2026-11-22 - A mask-guided result lands on the stack, not on a copied card

Decision: the composite is saved once. The source card gets the composite as a stack version plus the raw model output as a hidden child shown under that version. The generation record keeps the provider's own padded file for debugging, not as a version. The child reads "Raw model output", has no V number and no toggle, can be viewed, set as cover and downloaded, and deletes alone. Deleting the Mask edit removes both after a confirm. New runs crop the padding off the stored raw output so it keeps the source aspect, legacy stacks that stored it as the edit's parent are mapped to the same child for display. No extra card or file is made for the source.

Why: the version stack already holds every edit of a record. A copied card would split the chain and show the same image twice. The raw output stays reachable without a second control.

Rejected: a copied card that points at the same file, and a hidden row behind a "Show raw model output" toggle.

## 2026-11-22 - Glass tints stay at 88% Light and 80% Full

Decision: `--color-glass-light` is `#23262ae0` at 88% and `--color-glass` is `#23262acc` at 80%. Light has no backdrop blur. Full adds blur.

Why: over video the earlier tints were too thin and the type lost contrast. Full carries the blur, Light keeps the tint and rim without one.

Rejected: one tint for both levels, which made Light muddy and Full washed out.

## 2026-11-22 - Borders stay solid

Decision: no dashed or dotted borders anywhere. `local/no-dashed-borders` fails `className` text that contains `dashed` or `dotted`. Empty slots use a solid 1px border or the glass control fill.

Why: dashed borders read as a placeholder bug next to the glass system, and a solid line keeps the control tiers consistent. A lint rule stops the next empty state from bringing them back.

Rejected: a one-off cleanup that drifts back with the next empty state.

## 2026-11-22 - Mask mode reuses the normal picker

Decision: the mask primary image opens the same picker as the rest of the app, with `single: true`. The picker gets no mask branches. `single` caps the upload tab at one file and turns off multi-select.

Why: the picker was forked into a mask copy and drifted from the 0.5.2 behavior. One option keeps both paths on the same tiles, tabs and actions, so a picker fix reaches mask mode for free.

Rejected: a separate mask picker, which needed its own parity fixes every round.

## 2026-11-24 - One mask with numbered areas replaces the chips

Decision: the editor stores one mask document with up to `MASK_LIMIT` = 8 numbered areas, each a rect or a brush. An area links its own reference picture and the version it was linked at. Chips, their colors and the per-chip slot matching are gone. The area order is the badge number.

Why: colored chips forced one mask per color and could not say which picture a region came from. The models that take masks think in named regions with their own references, and an area document keeps that provenance through a reload. `maskAreaNumber`, `maskUnionSources` and `maskRefUsages` read the same document on both the editor and the server.

Rejected: colored chip slots kept for muscle memory, and a single reference list shared by every area.

## 2026-11-24 - Each transport gives its best quality and every result composites back

Decision: `maskTransportFor` picks `native-areas` when the preset takes masks with prompts and has a mask slot per area, `native-union` when it takes masks without per-area prompts or has fewer slots than areas, and `guide` when it takes no mask. Every transport composites the model output back through the final mask, so pixels outside it equal the source. Native runs paste onto the source with the requested feather. The guide run sends the clean source and a full-brightness guide with red outlines, red tint and numbers, then colour-matches the output, grows the region to any change blob touching the area and feathers the final mask by 2% of the short side (at least 8 px) before the paste.

Why: the highest-fidelity route the model supports costs nothing extra in the job, so the app never falls back to the guide when native masks exist. Compositing back on every path is what makes the promise true: the model can redraw a whole image and only the areas change, and a native model that ignores its mask still leaves the outside untouched.

Rejected: always sending the guide, which spends a reference slot and a color match on models that take native masks, and trusting a native model to keep the outside pixels on its own.

## 2026-11-24 - A tool runs on the version it was opened from

Decision: every tool request carries `fromVersionId`. The server resolves the explicit version first, then the stack cover, then the record output, and an explicit version that the stack does not hold or that is not `completed` fails with 404. The mask editor stores the same version on its document. `assertToolAvailable` checks the resolved version against the availability table before the run.

Why: tools used to read the card cover, so the result branched from a different version than the one on screen. Carrying the version end to end makes the panel and the server agree, and a missing version fails loudly instead of quietly editing the cover.

Rejected: resolving the cover on the server when the panel had a version, and falling back to the cover for an unknown explicit version.

## 2026-11-24 - Every tool is listed, disabled with its reason

Decision: the stage menu, the card menu and the Tools pill render one list from `TOOL_KINDS`. `toolAvailability` walks the selected version and its parents and returns `{ enabled, reason }` for all seven kinds. An unsupported tool stays in the list with a media reason, and a repeated tool says why. The server repeats the check and answers 409.

Why: hiding a tool made the menu jump between versions and left no place to say why a run was impossible. One table on both sides means a stale panel cannot run a tool the record forbids.

Rejected: filtering the menu per media and per ancestry, and trusting the client as the only gate.

## 2026-11-24 - Clean up crops around the stroke and pastes back

Decision: the run computes a square around the painted box with a side of `max(512, longest * 1.6)`, shifts it inward near an edge, and pads the whole image to a square when the side would not fit. The mask is cropped with zero padding. After inference the square is pasted back through the painted alpha only, grown and feathered by 3 px.

Why: inpainting models take a square at a fixed input size, and cropping to the stroke keeps more detail than resizing the whole frame. Pasting through the painted alpha is what keeps pixels outside the stroke byte for byte.

Rejected: running the model on the full frame, and pasting the whole model square back without a mask.

## 2026-11-24 - Blur background mixes six blur copies by depth

Decision: the depth map is normalized and the focus is its 90th percentile. Each pixel takes `smoothstep(0.05, 0.5, |depth - focus|)` times a cap of `strength / 100 * 0.02 * longSide`. Six blur copies are rendered once and each pixel mixes the two nearest copies.

Why: one global blur either blurs the subject or leaves the background sharp. A depth ramp gives a focus falloff, and a few fixed copies make per-pixel radii affordable without a second convolution per pixel.

Rejected: a per-pixel Gaussian, a threshold cutout, and one radius for the whole frame.

## 2026-11-25 - One depth model, no V2 fallback

Decision: Depth Anything V3 Small is the only depth model. Blur background is disabled with the missing-model reason until its pack is installed, so the model stays in the model list for download.

Why: the V2 fallback silently changed the depth scale and hid a missing pack. One model keeps the preprocessing and the expected depth mode honest.

Rejected: keeping the V2 pack as a fallback, and inventing default preprocessing values.

## 2026-11-24 - Restore is three independent rows

Decision: Restore exposes faces, denoise and colorize as separate rows, each with its own model, request and version. Faces uses YuNet and GFPGAN, denoise uses SIDD NAFNet, colorize uses DDColor. A row that cannot run is disabled with a reason, and a faces run that finds nothing adds no version.

Why: the three repairs answer different questions and a user rarely wants all of them. Separate rows keep the model downloads small, let a missing model disable only its row, and keep the outcome per repair.

Rejected: one Restore button that chains every model, and always adding an empty version when no face is found.

## 2026-11-24 - Smooth motion keeps audio only when it keeps the duration

Decision: `2x` and `4x` multiply the frame rate and keep the audio. `slow` keeps the source rate with two frames per source frame, so the clip gets twice as long, and it drops the audio. A row whose output rate passes 120 fps is disabled with the reason. A scene cut repeats the first frame instead of blending across it.

Why: doubling frames at the same rate is the same clip in slow motion, and the original audio no longer lines up. A blend across a cut makes a ghost frame that reads as a glitch, so the cut keeps its hard edge.

Rejected: stretching the audio in slow mode, and blending across every pair.

## 2026-11-24 - One drag predicate for window and editor targets

Decision: `carriesMedia` accepts `Files` or `application/x-upai-media` and nothing else. The window overlay hides while a mask editor is open and lets the editor's own targets handle the drag. The editor canvas and the references area share `useEditorDropTarget`, which calls `preventDefault` only for a media drag.

Why: each target used to test drag types on its own, so a text drag could light one and not the other, and both the overlay and the editor painted at once. One predicate and one editor drag flag keep the targets in step.

Rejected: per-target drag checks, and letting the window overlay stay visible inside an editor.

## 2026-12-01 - Videos replace the downloads folder

Decision: generated videos, previews and records live in `$STORAGE_ROOT/videos`. Boot moves a legacy `downloads` folder once, with a rename or a copy that is verified before the source is removed, then writes `data/downloads-moved.json`. New refs use `videos/...` and old `downloads/...` refs resolve from the videos folder first, then the legacy folder.

Why: the folder holds the user's videos, not only downloads. The marker and the retry path make a crash during the move safe. The old namespace stays readable so existing records and edit stacks keep working.

Rejected: rewriting every stored ref, and leaving new videos in a folder named downloads.

## Deferred on purpose

| Item                                                                  | Why not now                                                                     | Bring it back when                                                                                                                                                                                                                                               |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| one owner for prompt conversion                                       | high risk, small gain                                                           | a prompt conversion bug shows up                                                                                                                                                                                                                                 |
| `p-queue` / `p-limit`                                                 | shutdown is done and tested, a rewrite adds risk there                          | queues need new behavior (priorities, pause per type)                                                                                                                                                                                                            |
| `aws4fetch`                                                           | saves about 1.5 MB, R2 code works                                               | the AWS SDK causes a real problem                                                                                                                                                                                                                                |
| `cmdk` model picker                                                   | 4 models                                                                        | more than about 10 models                                                                                                                                                                                                                                        |
| `react-hook-form`                                                     | one small form                                                                  | a second real form appears                                                                                                                                                                                                                                       |
| Virtual scroll (`@tanstack/react-virtual`)                            | content-visibility covers expected history sizes                                | history passes about 1,500 items or memory grows after deep scrolling. Spec: list with `measureElement`, grid virtualized by rows from width and zoom, load next page within 5 rows of the end, `scrollToIndex` for jump-to-item, players stop when scrolled out |
| Developer ID signing and notarization (macOS), code signing (Windows) | costs money. Until then the required macOS xattr step stays in the install docs | you publish beyond friends, or keychain prompts after updates get annoying                                                                                                                                                                                       |
