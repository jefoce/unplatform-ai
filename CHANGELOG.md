# Changelog

## 0.6.1 - unreleased

New models, model options that follow the provider catalog, mask blending, key storage controls, the Linux NVIDIA GPU pack, calmer waiting states and Copy for media.

### Added

- **Copy.** Copy in the card and viewer More menu, right after Download, with a copy icon and the platform shortcut hint, and a copy icon over each version thumbnail in details when you hover or focus it. The version copy button shows a Copy to clipboard tooltip and reads the same to screen readers. On desktop, an image puts a PNG image and a file reference on the clipboard, converting JPEG and WebP to PNG and keeping transparency, and a video puts a file reference only. The copied file uses the name Download would give it. On Linux without file references in the clipboard, the menu says Copy image and copies the image only. In the browser, images copy as PNG and video hides Copy. A toast says Copied or Copied file, and a failure explains why and offers Download.
- **HEIC and HEIF photos.** HEIC and HEIF photos import as JPEG, including from connected folders, where they list with thumbnails and preview as JPEG.
- **Mask blending.** A mask edit blends back into the image in one of two ways, chosen in the mask result settings on the prompt bar. The Blending chip shows an icon with Natural or Simple, and its tooltip reads Blending: Natural (smooth edges) or Blending: Simple (plain feather). Natural (the default) uses the 0.6.0 mask composite, adds a smooth border blend: pixels within 3% of the short side of the edited region (at least 16 px) mix back toward the source, so the edge fades without a hard border, and blends the model's light softly into the photo around the mask, up to 18% of the short side and never over 55% of the mask short side, while detail fades at the edge. No light change outside the mask keeps the border blend alone, and new objects are not spread. Simple is the 0.6.0 mask composite exactly and never changes pixels outside the mask. The mask result in Details names what ran in Edge, Blend, Color, Seam and Light (spread or unchanged). Blending cannot add new shadows or reflections for an inserted object; only the generative model can.
- **Key storage.** The Keychain access dialog shows only when access is missing. Before reading saved keys the app checks keychain access silently. With access, keys load with no dialog and no toast. When the system needs access, the dialog lists the keys found and explains why keys live in the system keychain, with Continue, Not now and Use a file instead. Continue closes the dialog, and Keys restored appears only after Restore. After a reinstall with keys still in the keychain, a dialog offers Restore or Not now, and Settings > Keys keeps Restore keys available until you restore keys or save a key. Settings > Keys offers Local file (less secure) on every OS, and System keychain (recommended) where the system has one. The file is ~/.unplatform-ai/secrets.json with mode 0600 on macOS and Linux and current-user permissions on Windows, and shows the warning that keys in a file aren't encrypted. Switching stores asks for confirmation, moves saved keys after you confirm and keeps the old store unchanged if the move fails. On Linux without a keyring, saving shows Save to file and Cancel and never switches silently. Denied or failed access shows Keychain access was denied in Settings with Try again and Use a file instead. Removing a key asks for confirmation first. On macOS choose Always Allow: Always Allow is tied to the app's code signature, and because the app is ad-hoc signed and not notarized, macOS asks again after an update. On Linux your keyring may ask to unlock, and Windows Credential Manager never prompts.
- **Linux NVIDIA GPU pack.** On 64-bit Linux with an NVIDIA GPU, Settings > Engine offers an optional NVIDIA CUDA runtime pack, not included in the installer. It needs your installed NVIDIA driver, CUDA 12 and cuDNN 9, and there is no GPU path for AMD or Intel GPUs. The pack is MIT licensed, version 1.31.1, pinned to its size and SHA-256, shows Download, Cancel, Delete and progress, and is stored under ~/.unplatform-ai/engines/onnxruntime-cuda/1.31.1/ so it survives app updates and is used only by the matching ONNX Runtime version. Settings > Engine offers Auto, CPU and GPU (CUDA), and the readiness check reports No NVIDIA GPU, CUDA 12 not found, cuDNN 9 not found, GPU pack not installed (Download) with a Download button, or GPU benchmark failed. A missing driver or an unsupported system disables GPU (CUDA) with Not available on this computer. Settings > Storage shows an Engines total. TensorRT is not included.
- **New models.** Video: Seedance 2.6, Muse Video 2 from Meta and MiniMax H3 Max. Image: Muse Image 2 from Meta.
- **Failing models.** When a model's last two submits within an hour failed at the provider, its picker row and Model card show "Failing at the provider right now" with the last reason on hover. It clears after a success or an hour and never blocks Generate.
- **Audio chip.** The Video prompt chip reads On or Off with the speaker icon, while Details, cards and the viewer keep Audio on and Audio off.

### Changed

- **Model options** follow the provider catalog. FLUX 3.1 Image and FLUX 3.1 Video gain Low and High quality, default High, using the shared quality chip. FLUX 3.1 Video gains 2:1 and 9:21 aspects, takes a start frame only and drops seed. FLUX 3 Klein gains seed. Wan, Seedance, Gemini Omni, MiniMax H3, Nano Banana 3, Seedream and GPT Image match their model options for durations, aspects, resolutions, backgrounds, audio support and reference limits. Image count is 4 for every model, including ComfyUI, with the price scaled by count, and each call keeps its own seed when the model takes one. Seed shows only where the catalog supports it, and every ComfyUI model shows the control. A workflow with no seed input shows it disabled and sends no seed. Drafts, model switches, reuse and regenerate explain when a stored option is removed or reset.
- **Option chips** match the height of the other controls in their row, fit their text, and show their name and current value in a tooltip.
- **Prices** come from the provider's billing lines. Exact live lines price exact-price models, including mask runs. Estimates are marked approximate, and a learned price from your last run applies only to approximate token pricing; each learned price carries the provider-line fingerprint it came from and stops applying when live rates change. An estimate learns from actual charges per model when it is off by more than 10%. The Reuse and Regenerate confirmations use live prices. Built-in preset prices show at once without waiting on custom endpoints, and the discount chip appears on the image bar model trigger.
- **Settings Save.** Engine device, Glass level and update checks wait for Save with every other setting. Closing with unsaved changes asks first, and Discard restores the previous values.
- **Quit protection.** Cmd+Q, Dock Quit and in-app quit share one guard when work remains, including queued and waiting tools. Quit continues only after Quit anyway, and Keep running or Cancel stays in the app.
- **Waiting states.** Spinners, pending rings and the generating glow animate on the compositor as static images, so the pending glow stays smooth in the desktop app instead of dropping to about 4 frames per second. The clock tick no longer re-renders the card around it, and the generating glow fades out inside the card at its largest scale instead of clipping.
- **Picker and uploads.** Picker tabs and Add folder stay visible, the upload screen waits while a file is uploading, folder tiles no longer overlap their badges, and the Blur focus Auto button hides while Auto is active.

### Fixed

- Finder drops, Choose from disk and Add folder were refused in the desktop app since 0.6.0.
- Preview Blur works on uploaded images and when a model is missing, with one download dialog from the Blur options chip. Clean up runs directly on uploaded images.
- Card action icons no longer shift on hover, and round buttons keep their icon sizes across History, the viewer, the top bar and selection.
- Generate shows only its spinner while a price estimate loads, with no price warning or error count. The warning appears only after the quote fails or settles as unknown, and a missing frame still shows at once. A missing prompt stays in the Generate tooltip until you type and clear the prompt, try to submit, or hit a real error, and the prompt error chip stays clear of Generate on the Image bar.
- Submit failures show inline where you are working with the provider's real reason, clear when the issue is fixed and name missing references. Missing reference tiles fit their actions and unuploaded frames block Generate.
- Google AI Studio storage rejections from Gemini Omni show "Google rejected the request (project storage is off)" with the way forward and the raw text under Details.
- References stay tied to their record, version and output across deletes, edits and downloads. A tool output is saved before its source version is removed, and an unconfirmed cancel keeps the record and files for retry.
- The Based on your last run tooltip sits centered above Generate in the prompt panel and bar.
- Model download progress updates on time instead of waiting on a 10 second cache window.
- Tool progress in History re-renders only the runs and placeholders that changed, so it stays responsive while several tools run.
- Error messages and Details popovers open above their control and stay inside the window.
- Settings storage counts only record files and names what it cannot read.
- Long prompts wrap inside the details panel instead of clipping at the right edge.
- The active picker folder tab scrolls into view, and video tool setting labels and chevrons stay inside the sidebar.

## 0.6.0 - 2026-12-16

Local image and video tools, a version stack for every edit, mask editing with any model, and many new models.

### Added

- **Tools.** Run Upscale, Remove background, Clean up, Restore, Blur background, Depth map and Smooth motion on any image or video from the Tools group in the model picker, the card menu, the viewer or a selection. Every tool action reads Generate, and the result is a new version of the item. A tool runs on the version shown in the viewer, uploaded files work as tool inputs, and a tool the version cannot run stays in the menu and says why.
- **Tool models.** Every tool offers Fast, Balanced, Quality and Anime model tiers where the role has them, downloads a missing model inline or in an upfront dialog with each pack's size and license, and lists the tool, model and settings in History.
- **Upscale** an image or a video 2x or 4x (Real-ESRGAN, with Fast, Quality and Anime tiers). Large images run in tiles.
- **Remove background** with Fast, Balanced or Quality (BiRefNet Lite), with a soft or hard edge, and save a PNG with transparency. On video it replaces the background with green.
- **Clean up** erases what you paint and blends the fill into the untouched pixels. Built-in Clean up previews the fill before you apply, and a custom ComfyUI workflow with UPAI Clean up appears in its model choices.
- **Restore** repairs faces (GFPGAN), removes noise (NAFNet) or colorizes a black-and-white photo, on images and on videos, frame by frame with smoothing over time.
- **Blur background** blurs by depth (Depth Anything V3 Small) and keeps the subject sharp. A large live preview shows the result, and moving Focus shows the depth as a field of dots.
- **Depth map** turns an image or a video into a grayscale depth map.
- **Smooth motion** makes a video smoother at 2x or 4x, or slows it to half speed.
- **ComfyUI tools.** Tool workflows from the ComfyUI pack (SeedVR2, BiRefNet HR, GMFSS, UPAI Clean up and UPAI Mask) appear in their tool or engine menus, under ComfyUI, next to the built-in engines.
- **Mask editing.** Paint numbered areas on an image, with brush, erase, shapes and click-to-select, then grow, shrink, feather or invert. Keep up to 8 areas and 50 undo steps, or export the mask as PNG. Give each area its own text and reference picture, and drag a picture onto an area to link it or onto empty canvas to add one. The prompt fills one line per area and keeps typed text when areas change. A mask draft survives a reload. A custom endpoint reports which mask tools it offers and the editor hides the rest. Any model can edit through a mask: it gets the form it supports, and the result is blended back so the rest of the image stays as it was. A mask edit lands as a version on the same item, with the model's raw output kept as a sub-version. A ComfyUI workflow with UPAI Mask appears in the mask model picker and uploads the mask with the job.
- **Versions.** Every edit joins one version stack on its item: pick the cover, compare with the previous version or the original, use any version as a reference or a tool input, or export every version. Hold `\` to compare with the parent or `Shift+\` with the original. Switching versions keeps zoom and pan, the original version cannot be deleted, and deleting a version with children asks first.
- **References.** Reference tiles and the start, end and tool input slots show a version chip when the item has more than one version, so the version you pick is the file the next job sends.
- **Selection.** The selection bar offers Reference, Upscale, Download, Delete and Clear. A single selected item offers Reference. Reference sends an item into the open tool input, and an item of the wrong media kind says which media the tool takes.
- **New models.**
  - Video: FLUX 3.1 Video, Seedance 2.5 Flash, Seedance 2.0 Mini, Gemini Omni 1.2 Flash, MiniMax H3 and Happy Wan.
  - Image: FLUX 3.1 Image, Nano Banana 3, Seedream 5.5, MiniMax H3 Image, and GPT Image 2.6 Flare and Sunburst.
- **Model icons** for each provider in the model picker, the Model card and the details.
- **Model downloads.** Built-in models download on first use, with progress, resume, license and size. Settings > Storage lists them, with Delete. The installer carries one copy of the ONNX runtime, and model packs stay out of the installer.
- **Engine device.** Settings picks Auto, CPU or GPU for local tools, and local models run on the fastest measured device.
- **Transparency.** Transparent images show a checkerboard behind them in the viewer, the version stack, the tiles and the picker. Saving a transparent image as JPEG is refused, so pick PNG or WebP.
- **Viewer.** Opens at once from the grid thumbnail, and a version shows its stage thumb until you zoom past 100%.
- **Glass setting:** Full, Light or Off. Linux offers Light and Off. Full drops to Light when frames run slow.
- **Jobs button** next to Filter, listing everything running or waiting (generations, tools and downloads), with its queue position and Cancel. A custom ComfyUI tool run shows the pack's queue position and progress. A second local run waits and names the tool that holds the queue.
- **Reconnect.** The app shows Reconnecting while the local server restarts, then resumes without a reload.
- **Short tour.** About links to the Unplatform website, and the first-open toast offers Show me and Not now.
- **Demo mode** replays recorded runs, so a demo needs no key and sends no request.

### Changed

- **Security:** the desktop background process inherits only allowlisted environment names, so secrets and mock switches stay out.
- **Deprecated models move to their successors.** Nano Banana 2, 2 Lite, Pro and the original move to Nano Banana 2.1. FLUX 3 Klein moves to FLUX 3.1 Image, GPT Image 2 to GPT Image 2.6 Sunburst, and Wan 3.0 Prime to Wan 3.0. The picker hides them, History keeps the old names and prices, and Reuse or Regenerate switches to the successor with a notice and Undo. Undo restores the old model for this draft.
- **Prices:**
  - Model rows show a starting price (`$0.03/s+`).
  - Generate shows the struck list price next to the final price when there's a discount.
  - Estimates count every input image a run sends.
  - Local runs show no price in the picker unless the endpoint sets one, and Free in History and details. Amounts under a cent keep three decimals, and a missing price shows Unknown.
- **History.** History filters by origin, so Tools entries sit apart from generations, and items are sorted by latest activity, so an item you just edited comes to the top.
- **Cancel:** a paid run can be cancelled only in the short grace window before it's sent. Local tools can always be cancelled, stop at once including video tools, and the next starts right away.
- **Errors** collect in one indicator with a readable message, and the raw text under Details.
- **ComfyUI endpoints** say when they serve no models, when a workflow is out of date and how to fix it, and when ComfyUI was reset or is older than supported.
- Closing the window quits the app on Windows and Linux. macOS keeps it running.
- **References.** A reference links through the native file dialog, an OS drop or a connected folder, and copies bytes only when no link is possible.
- **Local tools** run in their own processes at lower priority, so the app stays responsive while they work. A crash stops only that tool, and a tool running when the app quits stops instead of restarting.
- **Progress:** a run shows a ring and a percent only for real progress. Waiting, saving and unknown progress show one spinner.
- **Disk use.** Image tool runs write only the final result, so they wear the disk less.
- **Folder move:** the old downloads folder moves to videos once, and stored paths are repaired.
- **The interface:** a refreshed prompt bar, one control height per size, solid borders, stronger glass tints, and in-app confirmation dialogs instead of browser prompts. The web context menu is replaced outside text fields.

### Fixed

- Clearing the prompt, deleting an endpoint and stopping a paid job ask first.
- The image price estimate counts the prompt text the run really sends.
- Dragging across buttons and labels no longer selects their text.
- A card whose thumbnail fails shows a neutral placeholder.
- A preview thumbnail stays painted while the full image loads, so opening an image no longer flashes.
- A pending card stays still when reduced motion is on.
- Thumbnails on the hidden tab stay loaded, so switching tabs doesn't reload them.
- Muted text is easier to read on glass.
- A restart no longer reports an already finished job as done again.

### Known issues

- After several long video tool runs, the app keeps up to about 1.1 GB of memory until restart. A later version moves video decode and encode into its own process.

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
