<h1>
  <img src="docs/images/header-light.svg#gh-light-mode-only" height="56" alt="Unplatform AI">
  <img src="docs/images/header-dark.svg#gh-dark-mode-only" height="56" alt="Unplatform AI">
</h1>

> Generate images and video with OpenRouter models or your own ComfyUI workflows through the [Unplatform AI node pack](https://github.com/jefoce/unplatform-ai-provider-node). Built-in tools (upscale, remove background, clean up, restore, blur background, smooth motion and the mask editor) run on your computer after a one-time model download, with no cost per run for the local models. You pay the models' price through your own OpenRouter key, with no subscription or markup, and every result stays on your machine.

![Screenshot](docs/images/screenshot.png)

## Tools

Built-in models download once and then run on your machine, with no cost per run. Every run adds a version, so the original stays. A mask prompt edit runs on the image model you pick. See [the tool guide](docs/user/TOOLS.md).

- **Upscale**: enlarge an image 2x or 4x, or upscale a video frame by frame.
- **Remove background**: cut the subject out of an image or a video, in Fast, Balanced or Quality.
- **Clean up**: paint over something and erase it.
- **Restore**: sharpen faces, remove noise, or colorize a black-and-white photo.
- **Blur background**: keep the subject sharp and soften the rest.
- **Depth map**: render the subject distance as a grayscale image or video.
- **Smooth motion**: add frames to a video at 2x or 4x, or play it at half speed.
- **Mask edit**: paint numbered areas and give each one its own prompt or reference, or export the mask as a PNG.

## Models

- Wan 3.0
- Happy Wan
- Seedance 2.0 / 2.0 Mini / 2.5 / 2.5 Flash / 2.6
- FLUX 3.1 Video / Image
- Gemini Omni 1.2 Flash
- MiniMax H3 / Max / Image
- Muse Image 2 / Video 2
- Nano Banana 2.1 / 3
- Seedream 5 Flash / Lite / Pro / 5.5
- GPT Image 2.6

Local models from ComfyUI appear in the picker when you add an endpoint in Settings. Their names and settings come from the workflows you save in ComfyUI.

Prices come live from OpenRouter.

## Linux NVIDIA GPU pack

On 64-bit Linux with an NVIDIA GPU, built-in tools can use CUDA instead of CPU. This GPU path needs an NVIDIA driver you install yourself, CUDA 12 runtime libraries and cuDNN 9. There is no GPU path for AMD or Intel GPUs.

The NVIDIA CUDA runtime pack is an optional download in Settings > Engine, not part of the installer. It is the ONNX Runtime 1.31.1 CUDA 12 provider pack, MIT licensed, 450,233,079 bytes (about 430 MiB), with its size and SHA-256 pinned. Settings > Engine shows its version and license, progress, and Download, Cancel and Delete. The pack is stored under `~/.unplatform-ai/engines/onnxruntime-cuda/1.31.1/`, survives app updates, and is used only when its version matches the ONNX Runtime version the app ships (1.31.1).

Settings > Engine offers Auto, CPU and GPU (CUDA) where supported, and Engine packs says Only available on Linux x64 on other systems. The GPU check runs the NVIDIA driver, CUDA 12, cuDNN 9, the installed pack and a small benchmark in order. Its stage reasons are `No NVIDIA GPU`, `CUDA 12 not found`, `cuDNN 9 not found`, `GPU pack not installed (Download)` and `GPU benchmark failed`; the last stage gives a Download button. A missing driver or an unsupported system disables GPU (CUDA) with `Not available on this computer`. Auto uses the GPU only when the whole check passes and otherwise runs on CPU. TensorRT is not included. Settings > Storage lists an Engines total for installed packs.

## What you need

- macOS on Apple Silicon, Windows 10/11, or 64-bit Linux with glibc 2.35+ (Ubuntu 22.04, Debian 12, Fedora 36 or newer).
- An OpenRouter account with credit for OpenRouter models. You pay only for what you generate.
- Optional: Cloudflare R2 for video or sound references. The free tier is 10 GB, the app stays under 8 GB, and it deletes references it has not used for 30 days.
- Optional: ComfyUI with the [Unplatform AI node pack](https://github.com/jefoce/unplatform-ai-provider-node), which publishes your saved workflows as models. [Setup guide](docs/user/COMFYUI.md)

## Install

Download the file for your computer from the [Releases page](https://github.com/jefoce/unplatform-ai/releases/latest). Each release has a `SHA256SUMS.txt`.

### macOS

1. Open the `.dmg` and drag Unplatform AI into Applications.
2. Before the first launch, run this in Terminal: `xattr -dr com.apple.quarantine "/Applications/Unplatform AI.app"`
3. If macOS still blocks it, use System Settings > Privacy & Security > **Open Anyway**.

> [!WARNING]
> Run the command only on the app downloaded from this repo. It removes Apple's quarantine flag from that copy. Do not run it on an app from anywhere else.

### Windows

1. Run the `-setup.exe`.
2. If "Windows protected your PC" appears, choose **More info**, then **Run anyway**.

No administrator rights are needed, and the app appears in the Start menu.

### Linux

The `.deb` and `.rpm` use your system WebKitGTK and GStreamer. The AppImage is a portable fallback with older bundled libraries.

- **Debian or Ubuntu:** `sudo apt install ./unplatform-ai-*-linux-x64.deb`
- **Fedora or openSUSE:** `sudo dnf install ./unplatform-ai-*-linux-x64.rpm`
- **AppImage:** `chmod +x unplatform-ai-*-linux-x64.AppImage`, then run it. If FUSE 2 is missing, install `libfuse2` (Ubuntu 22.04, Debian 12) or `libfuse2t64` (Ubuntu 24.04 or newer).

## First run

1. Add an OpenRouter key in Settings if you use OpenRouter models. [OpenRouter guide](docs/user/OPENROUTER.md)
2. Optional: add R2 for video or sound references. [R2 guide](docs/user/CLOUDFLARE-R2.md)
3. Optional: install the [Unplatform AI node pack](https://github.com/jefoce/unplatform-ai-provider-node), save a workflow, then add the endpoint in Settings. [ComfyUI guide](docs/user/COMFYUI.md)

Pick a model, write a prompt, and press **Generate**. The button shows the price, and you have 10 seconds to cancel before anything is sent. Keep the app running until the result is saved. If you quit, it downloads the result on the next start, within a few hours.

On macOS, the first save asks for keychain access once. The app explains the prompt first and offers **Use a file instead**. Choose **Always Allow**.

## Updates

The app checks 15 seconds after launch, then every 12 hours, and shows a notice when a new version exists. Settings > **App** has the switch for that check and **Check now**.

- **macOS and Windows:** **Install and restart** downloads the new version and installs it in place.
- **Linux AppImage:** the same button replaces the running AppImage.
- **Linux `.deb` and `.rpm`:** use **Download** to open the [Releases page](https://github.com/jefoce/unplatform-ai/releases/latest), then install with `apt` or `dnf` as before.

After an update on macOS, the first launch asks for keychain access once. Choose **Always Allow**. The app is ad-hoc signed and not notarized, so the OS asks again after each update.

## What the statuses mean

| Status                       | What is happening                                                                                                                   | OK to quit?                                           |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Processing                   | 10 seconds before sending, or the model is starting. Cancel works during the first 10 seconds, nothing charged                      | Better not                                            |
| Uploading                    | Sending reference files to storage, nothing charged                                                                                 | No, it fails                                          |
| Sending                      | Handing the job to OpenRouter                                                                                                       | Yes, it finishes sending first                        |
| Generating                   | The model is making your video or image, charged when it finishes                                                                   | Yes, reopen within a few hours                        |
| Downloading                  | Saving the finished video to your computer                                                                                          | No, wait a moment                                     |
| Completed                    | Saved                                                                                                                               | Yes                                                   |
| Failed                       | Usually not charged. The card says why                                                                                              | Yes                                                   |
| Expired                      | Charged if it finished. Check OpenRouter activity                                                                                   | Yes                                                   |
| Cancelled                    | Never sent, nothing charged                                                                                                         | Yes                                                   |
| Waiting for ComfyUI          | ComfyUI is busy with another job. No charge unless the endpoint has a price set.                                                    | Yes, with Stop in ComfyUI                             |
| In queue, N ahead            | Waiting in the ComfyUI queue. No charge unless the endpoint has a price set.                                                        | Yes, with Stop in ComfyUI                             |
| ComfyUI offline, will resume | ComfyUI is not reachable. No charge unless the endpoint has a price set. If ComfyUI restarts, the job fails with ComfyUI restarted. | Quit is safe. The app checks again on the next start. |

## Where your files are

Everything is in `.unplatform-ai` in your home folder (hidden, on macOS press Cmd+Shift+. in Finder).

- `videos`: your videos with a preview and settings for each.
- `images`: your generated images with a record and file for each.
- `models`: built-in models downloaded on first use.
- `engines`: optional GPU engine packs downloaded in Settings > Engine.
- `secrets.json`: your keys when you choose local file storage.
- `edits`: the saved version stack and mask edits for each card.
- `masks`: mask PNGs and drafts.
- `uploads`: pictures and clips you pasted or dropped. Files picked from your disk are linked, not copied.
- `data`: the folders you connected for linked files.
- `.cache`: thumbnails. Safe to delete while the app is closed.
- `runtime`: the app's server copy. Restaged on the next launch.

To back up or move to a new computer, copy the whole folder, then enter your keys again or restore them from the system keychain if they are there.

To remove the app completely, quit it, then delete the `.unplatform-ai` folder. That removes your records, downloads, models, engine packs and any local `secrets.json`. Keys stay in your system keychain until you remove them there.

## Where your keys are stored

Your system keychain is the most secure place for API keys. On macOS and Windows they never touch a plain file.

The app checks the system keychain silently before it reads any saved key, without opening a system prompt. With access, keys load with no dialog and no toast. The Keychain access dialog appears only when that check says the system needs access, and lists the keys it found. **Continue** asks the system for access and closes the dialog, and **Keys restored** appears only after **Restore**. **Not now** continues without keys and shows: Without keys, Generate and model tests won't work. Add keys in Settings > Keys when you're ready. **Use a file instead** moves storage to a local file.

If the system keychain already holds keys this app has no record of saving, for example after a reinstall, a dialog says Unplatform AI found keys saved earlier in your Keychain (or Credential Manager or keyring): and offers **Restore** or **Not now**. Not now leaves a **Restore keys** button in Settings > Keys until you restore keys or save a key.

If access is denied or the read fails, Settings shows **Keychain access was denied** with **Try again** and **Use a file instead**: Try again, or store keys in a local file instead. Key fields stay unavailable until access works or you choose a file.

Settings > Keys offers **Local file (less secure)** on every OS, and **System keychain (recommended)** (macOS Keychain, Windows Credential Manager or Linux Secret Service) where the system has one. A file needs no keychain access. It is `~/.unplatform-ai/secrets.json`, with mode 0600 on macOS and Linux and permissions limited to your current Windows user account (ACL). Switching stores asks for confirmation first, moves every saved key after you confirm, and leaves the old store unchanged if the move fails. Removing a key asks for confirmation first, and the saved key will be removed when you save.

> [!WARNING]
> Keys in a file aren't encrypted. Any app or script running under your user account can read them. Use this only if you don't want to give Unplatform AI keychain access.

Before switching to a file, a dialog titled Store keys in a file? compares System keychain (Encrypted by your OS. Other apps can't read it.) with File (Not encrypted. Any app running as you can read it.). It shows the file path `~/.unplatform-ai/secrets.json` with a copy button and says Choose this only if you don't want to allow keychain access. Keep keychain is the default focused button. Use a file is the danger action.

On Linux without a Secret Service keyring, saving a key never switches silently: a warning says No system keyring was found on this system. Keys will be saved to `~/.unplatform-ai/secrets.json` with owner-only permissions (0600, or a Windows ACL). and offers **Save to file** or **Cancel**. Cancel stops the save. On other systems without a secure store, Settings shows the denied state instead so you can choose **Use a file instead**.

On macOS the system dialog offers **Always Allow**. Choose Always Allow. macOS asks again after an app update, because the app isn't notarized. Always Allow is tied to the app's code signature, and the app is ad-hoc signed and not notarized, so after an update the OS prompts again. On Linux: Your keyring may ask to unlock. On Windows: Credential Manager never prompts.

## Costs and privacy

- Unplatform AI is free and adds no fee. The wallet pill shows what is left of your key's credit limit, or your account balance when you add an optional read-only management key.
- No account, no tracking, no telemetry, no server of ours. Keys stay in your system keychain, or in a local file if you choose that in Settings > Keys.
- Your text and pictures go to OpenRouter and the model's provider. Video and sound references go to your own R2 bucket as private links that expire after 2 hours.
- ComfyUI jobs run on your own computer or network and need no OpenRouter key.

## If something goes wrong

- "Your OpenRouter key is not set." Save a key in Settings.
- "Your OpenRouter key is not valid." Create a new key and save it. [OpenRouter guide](docs/user/OPENROUTER.md)
- "Cloud storage is full." Wait 2 hours, or use shorter clips. [R2 guide](docs/user/CLOUDFLARE-R2.md)
- ComfyUI is unreachable or does not speak `upai/1`. Check the endpoint and the node pack. [ComfyUI guide](docs/user/COMFYUI.md)
- Anything else: send the last lines of `.unplatform-ai/logs/server.log`.

## License

Unplatform AI is licensed under AGPL-3.0-only. See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the bundled runtimes, libraries and model licenses.

## For developers

[DEVELOPMENT.md](docs/DEVELOPMENT.md) · [ARCHITECTURE.md](docs/ARCHITECTURE.md) · [SECURITY.md](docs/SECURITY.md) · [DECISIONS.md](docs/DECISIONS.md)

Run `pnpm dev` and open the session link it prints at startup.

---

Not affiliated with any commercial AI video platform.
