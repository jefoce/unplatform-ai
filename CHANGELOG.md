# Changelog

## 0.6.0 - 2026-12-16

Built-in image tools, a version stack for every edit, and a glass setting.

### Added

- Video models Flux 3.1 Video, Happy Wan, Seedance 2.5 Flash, Seedance 2.0 Mini, Gemini Omni 1.2 Flash and MiniMax H3.
- Image models Flux 3.1 Image, Nano Banana 3, Seedream 5.5 and MiniMax H3 Image.
- GPT Image 2.6 Flare and Sunburst.
- Upscale an image 2x or 4x with Real-ESRGAN. Open it from the stage, the card menu or a multi-image selection. Large images run in 512 px tiles with a 32 px overlap.
- Remove the background with u2net and ISNet as the Fast and Balanced matting models or BiRefNet Lite as Quality, and save a PNG with alpha. Choose a soft or hard edge and preview the result on a checkerboard. Saving a transparent image as JPEG is refused.
- Upscale a video 2x or 4x, or remove its background onto a green screen. Both run one frame at a time, keep the frame rate and audio, and add a version with its duration.
- Clean up paints over an object on an image. The tool crops around the painted area, runs inpainting, and blends the result back, so pixels outside the stroke stay as they were. Pick Fast or Quality, or a custom ComfyUI workflow that includes UPAI Clean up.
- Restore has three rows: Faces with GFPGAN under the NVIDIA StyleGAN2 non-commercial terms, Denoise with NAFNet SIDD, and Colorize a black-and-white photo. Each row shows its install state and adds its result as a version, and a colorize run on a color image says why it cannot run.
- Blur background keeps the subject sharp and blurs the rest by depth. The subject mask keeps a portrait sharp while a Focus slider sets the sharp depth plane from 0 to 100. A strength slider sets how far the focus falls, and a preview renders before the full run. Depth Anything V3 Small is its only depth model and must be installed first.
- Clean up renders a preview after each painted selection, and the painted area fills in before you press Apply.
- A reference tile shows a version chip when its card holds more than one version, and the popover lists the used version first.
- A reference picture, a start or end frame and the bar tool input show the same version chip, so the version you pick is the file the next job sends.
- A single selected item offers Reference in its selection toolbar.
- Reference sends an item into the open tool input, so the tool runs on that picture or video. Video cards and menus offer Reference, and an item of the wrong media kind says which media the tool takes.
- Smooth motion makes a video smoother at 2x or 4x, or slows it to half speed with frames in between. The 2x and 4x modes keep the original audio.
- Remove background gains a Quality tier with BiRefNet Lite for finer edges. It downloads on first use at 157 MiB and sits next to Fast and Balanced.
- A mask editor over the viewer: paint or erase, click to select a subject, then invert, grow, shrink or feather. Keep up to 8 areas and 50 undo steps, or export the mask as PNG.
- When a custom endpoint advertises the mask_tools.v1 feature, it reports which editor tools it offers and the editor hides the rest. With no list, or without the feature, every tool stays.
- Generate from a mask. Paint one or more numbered regions on an image, link reference pictures to each region, and the result blends back into the source. The raw model output stays one toggle away.
- Drag a picture from the picker or the library onto an area to link it, or onto empty canvas to add an area at that spot.
- Each model receives the mask in the best form it supports, one mask per area, one merged mask, or a guide image. The result blends back into the source in every case.
- The prompt fills in one line per area and its reference, and keeps the text you typed when areas change.
- A mask draft survives a reload. A missing area file drops that area, and a missing source clears mask mode.
- Send a mask to a ComfyUI workflow that includes UPAI Mask. Run with picks the model and takes an optional prompt, and the mask uploads with the job.
- A custom ComfyUI tool run shows the pack's queue position and progress while it runs.
- Every tool result joins one version stack on the card. Choose the cover, branch three levels deep, hold `\` to compare with the parent or `Shift+\` with the original, export every version, or save one as a new card.
- A running tool keeps its panel open with a progress row and Cancel, and adds a placeholder row to Versions that turns into the new version. A second run waits and names the tool that holds the queue.
- Built-in models install on first use into the app data folder. The dialog shows progress and resumes a failed download from the bytes on disk. Settings > Storage lists each model with its size, state and a Delete button.
- Every tool offers Fast, Balanced, Quality and Anime model tiers where the role has them. Pick a tier in the tool panel, download it inline, and the run sends that model id. Custom ComfyUI engines stay in the same picker.
- A Glass setting with Full, Light and Off. Full is the default.
- A tool run that needs a model you do not have opens a dialog with every needed pack, its size and its license, then starts the download so the run begins when it is ready.
- Pick a tool from the Tools group at the top of the model picker, on the Image or Video tab, to run it on one image or video. Its settings use the same controls as a model's, and the result is a new history item.
- The ComfyUI pack runs its tool engines inside the tools and never as models: SeedVR2 for Upscale and Restore, BiRefNet for matting, and GMFSS for smooth motion.
- Mask mode sends the painted mask to a pack model that takes one natively, instead of a marked guide image.
- The selection bar offers Reference, Upscale, Download, Delete and Clear for the selected items.
- Transparent images show a checkerboard behind them in the viewer, the version stack, the tiles and the picker.
- A tool run appears in History with its tool, model and settings, and opens the same details as a generation.
- Uploaded files work as tool inputs.
- Tools run on the version shown in the viewer, not the cover or the last result.
- Cancel stops a tool at once, including video tools, and the next tool starts right away.
- Local tools that were running when the app quit no longer restart by themselves.
- A jobs button next to Filter lists everything running or waiting (generations, tools, downloads) with its queue position and Cancel.
- Faster local tools: each model runs on the fastest measured device, and Upscale Quality is about 15 times faster on Apple silicon. Video background removal takes about 41 s for a 5 s clip, down from about 12 minutes.
- Settings > Engine picks the device: Auto, CPU or GPU. Each version shows the device it used.
- Clean Up runs as you select and saves one version when you press Apply.
- The viewer opens instantly from the grid thumbnail, and a version shows its stage thumb until you zoom past 100%.
- The app shows Reconnecting while the local server restarts, then resumes without a reload.
- Demo mode replays recorded fixtures, so a demo run needs no provider key and sends no request.
- About links to the Unplatform website as a Short tour, and the first-open toast invites a short tour with Show me and Not now.

### Changed

- Deprecated models move to their successors: Flux 3 Klein to Flux 3.1 Image, Nano Banana 2, 2 Lite and Pro to Nano Banana 2.1, Nano Banana to Nano Banana 2.1, GPT Image 2 to GPT Image 2.6 Sunburst, and Wan 3.0 Prime to Wan 3.0. The picker hides them, History keeps their names and prices, and Reuse or Regenerate swaps to the successor with a toast and Undo.
- Reuse moves a deprecated model to its newer version, names the new model, the price change and the changed options, and Undo restores the old model for this draft.
- Closing the window quits the app on Windows and Linux. macOS hides the window and Reopen restores it.
- History filters by origin, so Tools entries sit apart from generations.
- A reference links through the native file dialog, an OS drop or a connected folder, and copies bytes only when no link is possible.
- The web context menu is replaced outside text fields.
- The old downloads folder moves to videos once, and stored paths are repaired.
- A release sidecar inherits only allowlisted environment names, so secrets and mock switches stay out.
- A run shows a ring and a percent only for real progress. Waiting, saving and unknown progress show one spinner.
- The mask editor uses numbered areas instead of colored chips. Each area keeps its own reference picture, outline and number.
- A tool runs on the version you selected, not on the card cover. The clean up and mask editors open on that version too.
- Every tool stays in the list. A tool the version cannot run shows why instead of disappearing.
- Tools open from one panel on the stage. The card menu lists the same tools and opens the same panel.
- A tool opened from the viewer bar renders as one compact row. A video run shows one Generate button and no price, while an image run keeps its own verb.
- The mask canvas clips at a fixed frame at every zoom, down to 25%.
- The Video tab puts Tools in the card menu, the Generate button spans the card, and the References box grows with its items.
- Primary buttons share one accent fill and one focus ring.
- Glass tints are stronger: Light at 88% and Full at 80%.
- Every border is solid. Dashed and dotted empty states are gone.
- The preview keeps its zoom and pan when you switch versions, and each compare pane shows its own backdrop.
- Full glass drops to Light when frames run slow, and Linux offers Light and Off only.
- The installer carries one copy of the ONNX runtime. Model packs stay out of the installer, and each model downloads on first use.
- Every tool runs through one queue, so restore, blur, smooth motion and clean up take turns.
- Tool models share one pool that keeps at most 3 loaded and frees a model after 5 idle minutes.
- Image tool runs write only the final result, so they wear the disk less.
- The stage fills edge to edge at every zoom above fit.
- Adding or removing an area keeps each mask reference on its area.
- The status palette and the pending glow are rebuilt so each state reads by color alone.
- Every control in the prompt bar, history toolbar, tool footer and picker header uses one height per size.
- An engine smoke script checks the built local engines before a release.
- The docs cover the tools, the model downloads and the version stack.
- The Segment engine choice sits in its own row under the mask toolbar.
- A local model engine runs in its own child process, so a crash or a memory spike stops that engine instead of the app.
- Removing a folder or a selection asks in one in-app dialog instead of the browser prompt.
- Version rows are one flat list with no tree indentation, and the live version stays at the top until it lands.
- Model license ids use their exact SPDX spelling.
- The original version cannot be deleted, and deleting a version with children asks first.
- Prices show Free for a local run, up to three significant decimals under a cent, and Unknown when no price is known.

### Fixed

- Opening the mask editor closes the preview first.
- Installing a built-in model works again instead of failing with a bare `Not Found`. A missing download route now says to restart the app.
- The reference picker is disabled while mask mode is on, with a hint to close the mask editor.
- A mask draft reloads after a restart. A missing draft file clears mask mode instead of leaving an empty result.
- Version thumbnails show the source image behind a mask edit.
- Remove background reads the mask at the model's own input size, so the cutout covers the whole image.
- Dragging a box selects that box for segmentation instead of a single point.
- A model file hosted on a GitHub release asset downloads again.
- A packaged build finds the engine worker files beside the server, so a local tool engine starts from the built app.
- On Windows, each ONNX runtime copy sits beside its binding, so a packaged build finds it and a local tool starts from the installed app.
- Click segmentation lands on the pixel you clicked: SAM 2 reads the source at its own input size again.
- The mask is sent to ComfyUI with the right number of slots, so a single-area mask no longer shifts into the wrong channel.
- A card whose thumbnail fails shows a neutral placeholder instead of a broken image icon.
- Hovering a card action no longer shifts the icon.
- A pending card stays still when you turn on reduced motion.
- Version rows stay compact, and a tile shows one delete control.
- The prompt bar, model picker and layout toggle share the glass style, and toasts sit in the top right.
- Disabled tools and frame slots show their reason on keyboard focus, and reduced motion drops the pending glow.
- A tool whose model is not installed answers with a download prompt for that model instead of a server error.
- A mask reference links again when you drag it onto an area in the desktop app, and a painted shape lands on the pixels you drew over.
- The mask tool buttons stay square instead of stretching to the toolbar height.
- A thumbnail stays painted while the full image loads, so opening a version no longer flashes.
- Video reference labels keep their capital letters, the Tools menu labels are shorter, and an image error uses the provider's own wording.
- Video tools run in the built app: the bundled ffmpeg now carries the rawvideo encoder they need.
- In-app drags use one pointer layer, so a picture dragged onto a mask area or the canvas lands where you drop it.
- Deleting a mask area no longer leaves the next area selected or its reference behind.
- A restart no longer reports an already finished job as done again, and the notice names the restart.
- Using an item as a reference takes the selected version, not the cover, from the viewer, card and list menus, drag, details, the selection toolbar, paste and the picker. Clicking the chip opens the item at that version.
- The liquid Generate shape, rim and fillet are the same in the ready, hover, pressed, disabled, submitting and tool states, and the rim follows the real field and button box. The disabled and submitting label and spinner keep their contrast.
- The server gives a remote video job or video tool run up to 60 minutes instead of 15 before it fails it.
- A local engine that exits during a run reports a handled error instead of leaving the run hanging.
- The version hover preview stays open while the pointer moves inside the version list.
- The blur Focus slider stays inside its range.
- A rectangle drag that returns to its start adds no area, and sub-pixel jitter no longer changes a rectangle.
- Model license links open on desktop.
- The website link opens the browser on desktop, and the first-open toast action shows keyboard focus.
- Exporting the version stack retries a slow load and names the failure when it still fails.
- A cancelled boot drops the tool versions the run wrote before the quit.
- Thumbnails on the hidden tab stay mounted, so the first switch shows them without a reload.
- Muted text reaches at least 4.5:1 on Full glass, and a Linux control sits one step under a chip.
- Reusing a tool output as a new item keeps one card after a recheck or restart.
- Edit files written before a restart are swept, so the edits folder does not keep orphans.
- A reused mask area reference reopens as an editable box with handles.
- Dragging a mask reference or a layer badge draws that area's outline until release.
- The image price estimate counts the rendered prompt, the same text the run sends.
- A double click on Generate submits one paid job.
- Clearing the prompt, deleting a model, removing an endpoint, deleting a version and deleting a mask layer ask first. Stopping a paid job asks and says the provider may still charge.
- Dragging over buttons and labels no longer selects their text, while prompts and details stay selectable.

### Known issues

- After a video tool run, the app keeps up to about 950 MB of memory until restart. A later version moves the video pipeline into its own process.

## 0.5.2 - 2026-11-19

### Fixed

- A saved key set larger than 2048 bytes is read again instead of appearing empty after an update.
- A key lost under 0.5.1 cannot be recovered by the app and must be entered again. If the system keychain still holds the earlier entry, the key comes back on its own.
- A failed update install restarts the server instead of leaving the app dead.
- A second export to the same folder writes no duplicates, and every numbered name is checked.
- A record that keeps failing to poll now expires instead of holding every active slot.
- One bad entry in a custom model list no longer hides every other model.
- An unknown provider status no longer marks an endpoint offline.
- A failed upload check leaves no stray file behind.
- The catalog error no longer shows the raw custom id.
- An endpoint that comes back is usable again without waiting for the next health check.
- Third-party license texts ship with the app as one file, opened from Settings > About.
- A brief failure to read the endpoint list no longer fails running jobs.

## 0.5.1 - 2026-11-16

### Fixed

- Saving a video or a batch of images to a folder works again on desktop.
- Saving one image opens the same Save dialog as video, with the model name filled in.
- A failed save or update explains what happened in plain words, without a file path or an internal name.
- A failed update no longer restarts the app, and the release page stays one click away.
- On Windows, each key and endpoint token is stored in Credential Manager separately, so a long token list no longer fails to save.
- The window reopens on a connected display after a monitor is unplugged.
- A folder chosen through a symlink saves files into the real folder.
- Temporary files left by an interrupted save are removed on the next start.
- A batch save that fails partway reports how many files were already saved.
- The price appears right after a key is added, without switching tabs.
- The app no longer exits when its port is already in use by another program.
- Custom endpoints show Checking until the connection is confirmed after startup, and can't be used before that.
- Batch export skips files that are already in the folder with the same name and content.
- The model name shows while models load, never an internal id.
- An endpoint that can't be reached at startup shows that right away instead of Checking.

### Changed

- Thumbnails are smaller, 50 KB or less each, so the library uses less disk space and loads faster.
- Downloads are named after the model, or the prompt when the model has no name, with -2, -3 and so on when a name is already in the folder.

## 0.5.0 - 2026-11-10

Local image and video models from ComfyUI, with several endpoints and a badge for each.

### Added

- A ComfyUI custom endpoint provider over upai/1. Custom jobs need no OpenRouter key.
- Several endpoints, each with a CU badge, a label, an optional token and a Test button. An endpoint can be on this computer or on your network.
- Settings saves endpoints as a draft: add, edit and remove with Undo, then Save. A removed row disappears at once, and running jobs fail with "This endpoint was removed."
- Price modes: model price, free, per run and per second. A local model at zero hides its price, an override shows it.
- Custom image and video jobs, with the Waiting for ComfyUI and In queue, N ahead labels.
- Video jobs also show a progress percent.
- Stop in ComfyUI for a running video, and a quit guard explaining that ComfyUI keeps running the job.
- Custom models in the picker with ready, stale, invalid and unreachable states, descriptions, capability badges and compact resolution labels. Opening the picker refreshes the custom catalog; the Refresh button forces it.
- Custom resolutions from the endpoint's own labels and size table, including scale labels such as `0.9` and their pixel sizes.
- Per-kind reference labels and a shared fallback label, rendered in the prompt sent to ComfyUI.
- History facets, plus stored source and snapshot data so old entries keep their badge, title and workflow after an endpoint or workflow changes.
- Job notifications and history entries use the record's stored title and endpoint badge.
- The app deletes a finished ComfyUI result after it is safely saved.
- Reference files link from disk instead of being copied: native file dialog, OS drop, connected folders and generated outputs. The same file is reused once.
- Local video and audio upload to your own ComfyUI. Pictures and frames stay inline.

### Changed

- Local jobs share the smallest per-endpoint limit from ComfyUI, for video and image calls.
- Failed or cancelled local runs cost 0.
- An endpoint is marked offline only after repeated failed checks.
- References move across image, video and audio kinds.
- The viewer fades the full image in over the blurred backdrop, with no thumbnail layer.
- The app is now licensed under AGPL-3.0. Versions 0.4.0 and earlier stay MIT.

### Fixed

- Endpoint tokens, Test results and health stay attached to the saved URL, and Save cannot mix two edits.
- A lost ComfyUI job says ComfyUI lost this job.
- R2 rejects report the key, bucket or connection problem instead of `UnknownError`.
- Seedance real-person failures use the plain-text message when the error code is missing.
- A workflow saved again refreshes its models, fixes the draft's resolution, aspect and references, and blocks a renamed or missing workflow with its old title.
- Dragging an audio reference no longer stretches other tiles.
- Folder audio tiles show a waveform, and audio inputs show their details instead of a broken icon.
- Compact card actions on short tiles.
- The preview keeps the media picker open.
- Deleting an image right after viewing it no longer fails on Windows.
- The Image tab loads on its first open on Windows.
- Third-party notices and the license open from About in the desktop app.

### Security

- Custom requests use the saved origin, refuse redirects and cap JSON, image and video bodies.
- Endpoint tokens stay server-side, are capped and are shown only by their last four characters.
- Custom video downloads cap at 512 MiB and OpenRouter downloads at 2 GiB.

## 0.4.0 - 2026-11-03

The Image workspace, the Unplatform AI name and icon, and one pricing engine for images and videos.

### Added

- Image workspace: Image tab, masonry and grid views, floating prompt bar, image picker, favorites.
- Image models from Gemini, OpenAI, Seedream and FLUX, with the resolution, aspect, quality, background and seed controls each model supports.
- Images use the same history actions, viewer, references and batch selection as videos.
- The prompt and references stay after Generate, with a Clear button and Undo.
- Failed items can be selected and deleted in both tabs, with batch and single image download.
- Image job notifications appear on either tab.
- Model availability is checked against OpenRouter, and an unavailable model is blocked with the reason.
- Live image prices from OpenRouter.

### Changed

- Unplatform AI is the new name, icon and color.
- One pricing engine covers images and videos.
- Only the active feed page polls, and the grid renders the visible window.
- The image tab is full width, and the top bar fades while scrolling.
- History thumbnails and video posters are sharper.
- Zoomed photos pan smoothly on the GPU, and the wheel no longer zooms while you drag.
- The viewer shows the cached thumbnail first, then fades in the full image.
- Animations stay on when the system asks for reduced motion.
- Linux: panels and pills are solid, and the viewer backdrop is blurred on the server, so scrolling and playback render smoothly.
- Linux: the `.deb` and `.rpm` are the recommended packages, for faster rendering and hardware video decoding. The AppImage is the portable fallback.
- The app is smaller: the macOS download is about 34 MiB, measured.
- Browser mode needs the link printed at startup.
- Existing installs: 0.3.x gets the 0.3.2 update, which moves your history, settings and key, then 0.4.0 arrives from the new release page. If you install 0.4.0 by hand without 0.3.2, re-enter your key in Settings.

### Fixed

- Image seeds, references and supported parameters survive reuse and model switches.
- A failed image save no longer hides the outputs that did save.
- A batch export reports the files it had to skip.
- A favorite no longer flips back while a poll is in flight.
- Credits refresh after each job, when the window regains focus, and when you press Refresh.
- Credits include image spend.
- Status labels match the work.
- Cancel stays beside the status pill on one row, even in narrow tiles.
- Card actions hide again after you pick a menu item with the mouse.
- A failed poster no longer fails the video, and a fresh poster keeps retrying for a short time.
- The image picker matches the prompt bar width.
- Hover-only card and player controls stay reachable with the keyboard.
- On Windows, a file briefly locked by another program is retried on read, save, rename and cleanup, so downloads and thumbnails stop failing.
- Linux starts without waiting for the video decoder probe.
- Windows builds include the libvips notices.
- The updater plugin is past its zip security advisories.

## 0.3.1 - 2026-10-29

Fewer lost paid videos, a real R2 cap, and thumbnails that recover.

### Added

- Retry download on a video whose download failed, while OpenRouter still has the copy. No new charge.
- Settings warns when your OpenRouter key has no spend limit.

### Changed

- The R2 cap counts everything in the bucket and removes leftover files the app no longer uses, so it stays under 8 GB.
- The app only ever deletes its own files inside its storage folder.

### Fixed

- Finished videos download reliably, even when OpenRouter sends no backup link.
- A submit cut off during Sending warns that the job may exist, so you don't pay twice.
- Thumbnails retry before showing a placeholder, short clips get a poster, and edited linked files show their new thumbnail.
- The "generating" count clears when the running video is filtered out or on another page.
- Escape in a delete confirm no longer clears your selection.

## 0.3.0 - 2026-10-27

A roomier viewer with zoom, a live docked picker, paste and drop anywhere, and one copy per file.

### Added

- A bigger media viewer: blurred backdrop, rounded media without black bars, a close button, previous and next with the arrow keys (Shift+arrows seek), and playback that starts half a second after opening or switching.
- Zoom photos in the viewer: wheel or pinch, drag to move, buttons to zoom and fit.
- A Use button in every viewer adds the media as a reference or start frame, by mode, and shows when it is already attached.
- Frames and input thumbnails open the preview with previous and next.
- Paste or drop files anywhere in the app. In the desktop app, Finder drops link without copying.
- Videos loop until you pause them.

### Changed

- The media picker docks next to the references or frames box. Clicking a file attaches or removes it right away, tiles show the same number as @Image N, and any click outside closes it.
- Uploading or linking the same file again reuses the existing upload.
- Reuse closes the viewer so the loaded settings are visible.

### Fixed

- The Generate button shows no price, discount or spinner while it cannot run.
- A model with no endpoint pricing block logs a clear reason and keeps list prices.
- The preview shows Deselect for a selected file.
- List rows toggle selection with a click, the same as the grid.
- Release pipeline: sidecar and ffmpeg pulls that hit GHCR are reused instead of rebuilt.
- Dropping more files than fit says how many were skipped.

## 0.2.0 - 2026-10-26

Provider and storage layers, stricter lint, stored data validation.

### Added

- The app tells you about new versions and installs them from Settings.
- Unavailable models show as disabled with the reason they cannot run.
- The cost estimate includes the seconds of reference videos.
- Reference durations show their exact values.
- Files chosen in the folder picker are marked before you press Add.
- Step-by-step setup guides for OpenRouter and Cloudflare R2, linked from Settings.
- Settings shows how much R2 storage the app uses.
- List view darkens the video edges on hover, like the grid.

### Fixed

- The Test button in Settings works in the packaged app.
- Glass surfaces no longer render a broken blur on Linux.
- R2 status refreshes after you save the settings.
- Credits no longer show the previous key's numbers after a key change.
- The Cloudflare links in Settings open from the desktop app.

### Changed

- The Linux AppImage steps name the correct FUSE package for Ubuntu 22.04 and 24.04.
- The app keeps R2 storage under 8 GB, inside Cloudflare's free tier, and removes the oldest unused references first.
- The Generate button no longer spins while it is disabled.

## 0.1.0 - 2026-10-22

First release.

### Added

- A local studio for Wan 3.0, Wan 3.0 Prime, Seedance 2.0 and Seedance 2.5, with text, start frame, start and end frames, and image, video or audio references.
- History with search, filters, rerun, thumbnails and previews, multi-select with batch download, like and delete, plus the real cost reported by OpenRouter.
- 4K image references with automatic size steps.
- Background generation with notifications, a visible Downloading stage and a summary of videos that changed while the app was closed.
- Optional Cloudflare R2 storage for models that need links, with 2 hour links and 30 day cleanup.
- macOS, Windows and Linux builds published to GitHub Releases, with checksums.
- Status tooltips and plain-language provider errors, with the raw provider detail available on demand.
- Downloads retry every minute when the disk is full.
- A custom Node 24 small-ICU runtime. The app is 138 MiB and the DMG is 50 MiB (measured).
- Keychain storage on macOS and Windows, keyring or a private file on Linux.
