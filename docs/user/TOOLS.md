# Image and video tools

Open the tools from the **Tools** pill on the stage or from a card menu. Every run adds a version to the card, so the original stays untouched and you can compare or go back.

A tool that the current version cannot run stays in the list and shows the reason, for example that an earlier version already ran it.

## Clean up

Paint over something you want to remove and press **Run**. Clean up crops around the painted area, fills it in, and pastes the result back, so the rest of the picture keeps its pixels. The **Fast** engine is quick and light. The **Quality** engine fills large or busy areas better. Fast downloads about 28 MB and Quality about 200 MB.

A custom ComfyUI workflow that includes **UPAI Clean up** appears in the same engine picker. Pick it, and the painted mask uploads with the job.

## Restore

Restore has three rows:

- **Restore faces** finds faces and sharpens them with GFPGAN.
- **Denoise** removes camera noise with NAFNet SIDD. The row appears once its model is installed.
- **Colorize** adds color to a black-and-white photo. It is enabled only when the image reads as gray, and the row says so when the image already has color.

Each model downloads on first use. Before a download starts, the app shows its size, and Settings > Storage lists the installed models with their sizes.

## Blur background

Blur background keeps the subject sharp and blurs the rest. A **Strength** slider sets how quickly focus falls away. Press **Preview** to render a small version, then **Run** for the full image. The depth model downloads on first use, and the app shows its size before the download starts.

## Smooth motion

Smooth motion adds frames between the existing ones:

- **2x** doubles the frame rate.
- **4x** quadruples it.
- **Half speed** keeps the source frame rate with two frames per source frame, so the clip gets twice as long and the audio is dropped.

The 2x and 4x modes keep the original audio and the duration. A row stays disabled when the source frame rate or size is outside its limit, and the row says why. The RIFE model downloads on first use, and the app shows its size before the download starts.

## Remove background: Quality tier

Remove background offers **Fast**, **Balanced** and **Quality**. Quality uses BiRefNet Lite for finer edges and downloads on first use at 157 MiB. Fast and Balanced stay available for a quicker run.

## Custom ComfyUI engines

Clean up can run on a custom ComfyUI endpoint instead of a built-in model. Add the endpoint under Settings > Custom models and expose a workflow with **UPAI Clean up**. Ready models that declare the clean up role then appear in the Clean up engine picker. Clean up is the only new tool with a custom engine. Restore, Blur background and Smooth motion run on their built-in models only.

## Where the models go

Built-in models download on first use into the app data folder. The download dialog shows progress and resumes a failed download from the bytes already on disk. Settings > Storage lists every model with its size, state and a Delete button. Deleting a model frees the space, and the next run downloads it again.
