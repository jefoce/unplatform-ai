# Image and video tools

Open the tools from the **Tools** pill on the stage or from a card menu. Every run adds a version to the card, so the original stays untouched and you can compare or go back.

A tool that the current version cannot run stays in the list and shows the reason, for example that an earlier version already ran it.

## Upscale

Upscale an image 2x or 4x with Real-ESRGAN. Open it from the stage, the card menu or a multi-image selection. Large images run in 512 px tiles with a 32 px overlap, so memory stays bounded. A video upscales one frame at a time and keeps the frame rate and the audio.

## Clean up

Paint over something you want to remove and press **Run**. Clean up crops around the painted area, fills it in, and pastes the result back, so the rest of the picture keeps its pixels. The **Fast** engine is quick and light. The **Quality** engine fills large or busy areas better. Fast downloads about 28 MB and Quality about 200 MB.

A custom ComfyUI workflow that includes **UPAI Clean up** appears in the same engine picker. Pick it, and the painted mask uploads with the job.

## Restore

Restore has three rows:

- **Restore faces** finds faces and sharpens them with GFPGAN. Its weights carry the NVIDIA StyleGAN2 terms, which are non-commercial.
- **Denoise** removes camera noise with NAFNet SIDD. The row appears once its model is installed.
- **Colorize** adds color to a black-and-white photo. It is enabled only when the image reads as gray, and the row says so when the image already has color.

Each model downloads on first use. Before a download starts, the app shows its size, and Settings > Storage lists the installed models with their sizes.

## Blur background

Blur background keeps the subject sharp and blurs the rest. A **Strength** slider sets how quickly focus falls away. Press **Preview** to render a small version, then **Run** for the full image. The depth model downloads on first use, and the app shows its size before the download starts.

## Depth map

Depth map turns the subject distance into grayscale. Near stays bright and far stays dark. **Invert** swaps them. **Detail** Standard is quick, and High runs the model at a larger input side for finer depth. Images keep their size, and videos keep their frame rate, duration and size without audio. The depth model downloads on first use, and the app shows its size before the download starts.

## Adjust

Adjust changes light and color, and adds film grain, glow and lens effects. It runs on your computer and needs no model.

- Press **Adjust** next to **Tools** on a picture or video. The preview stays, and the settings take the place of the details.
- Pick a look or move the sliders. **Strength** controls the colors, including Fade. **Effects** controls grain, glow, dust, movement and the lens effects. Hold **Hold to compare** to see the original.
- The film looks go from clean to rough: **Film 65mm**, **Film 35mm**, **16mm** and **8mm**. **Vintage lens** bends lines, blurs the edges and adds color fringes.
- **Film** has fade, halation, bloom, grain, grain size and color, and dust. Videos also have film shake and flicker. **Lens** has vignette, soften, edge blur, distortion and chromatic aberration.
- **Match a picture** copies the color mood of another picture.
- **Save look** keeps your sliders for later. **Copy** and **Paste** move them to another picture or video.
- **Apply** adds a version to the same item. Open Adjust on that version to change its settings again.
- **Reset to original** in the menu shows the first version again. Your edited versions stay in the list.

The same looks and sliders are in the Timeline, under **Effects > Adjust**. There they change the clip at once, without a new version. An adjusted version brings its settings along, and the clip keeps its own copy of them. Film and lens effects make an export slower, because every picture of the clip is rendered with them first. The Timeline shows every video as solid, so a video with transparency loses it there, with or without adjustments.

Adjust cannot change HDR videos or videos with transparency yet. Pictures keep their transparency.

## Voice, music, effects

Sets how loud the voice, the music and the effects of a video are. It runs on your computer and needs a small model.

- Open it from **Tools** on a video in History. It is not in the reference and file picker previews.
- Move the sliders and press **Listen** to hear the mix with the video before you save it.
- **Save** changes the version on screen and adds no new one. The first run takes longest, the split is kept for the next.
- **Reset** brings the original sound back.

## Smooth motion

Smooth motion adds frames between the existing ones:

- **2x** doubles the frame rate.
- **4x** quadruples it.
- **Half speed** keeps the source frame rate with two frames per source frame, so the clip gets twice as long and the audio is dropped.

The 2x and 4x modes keep the original audio and the duration. A row stays disabled when the source frame rate or size is outside its limit, and the row says why. The RIFE model downloads on first use, and the app shows its size before the download starts.

## Remove background: Quality tier

Remove background offers **Fast**, **Balanced** and **Quality**. Quality uses BiRefNet Lite for finer edges and downloads on first use at 157 MiB. Fast and Balanced stay available for a quicker run.

## Mask edit

Press **Mask** in the image prompt bar to open the mask editor on the image you select. Paint or erase the area, keep several numbered areas, and give each area its own reference picture. **Apply** hands the mask set to the prompt box, and **Export mask** saves the mask as a PNG.

Type a prompt with the mask active to generate from the mask. The prompt fills in one line per area and its reference, and the run sends every area with the job, so one run can edit several regions at once. A custom ComfyUI workflow that includes **UPAI Mask** appears in the mask model picker. Pick it, type an optional prompt, and the mask uploads with the job.

## Custom ComfyUI engines

Clean up can run on a custom ComfyUI endpoint instead of a built-in model. Add the endpoint under Settings > Custom models and expose a workflow with **UPAI Clean up**. Ready models that declare the clean up role then appear in the Clean up engine picker. Clean up is the only new tool with a custom engine. Restore, Blur background and Smooth motion run on their built-in models only.

## Where the models go

Built-in models download on first use into the app data folder. The download dialog shows progress and resumes a failed download from the bytes already on disk. Settings > Storage lists every model with its size, state and a Delete button. Deleting a model frees the space, and the next run downloads it again.
