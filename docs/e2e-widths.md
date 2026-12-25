# E2E case widths

Moved to 1440 only because these case files check state, flows, labels or API payloads instead of layout or pixels. Cases still running at 2560 check geometry, clipping, hit testing, computed style or pixels.

| Case file | Reason |
|---|---|
| `audio-chip.mjs` | Audio chip text, focus and a11y state |
| `brand-icons.mjs` | Menu icon proof screenshots only |
| `clipboard-copy.mjs` | Clipboard payload and menu order |
| `comfy-tool-fixes.mjs` | ComfyUI tool error and reachability states |
| `comfy-tool-models.mjs` | Model picker engine rows and labels |
| `connect-accounts.mjs` | OpenRouter and Cloudflare sign-in flows |
| `custom.mjs` | Custom endpoint generation flows and labels |
| `flux-video-reference-price.mjs` | Reference pricing text and generation flow |
| `gemini-storage-off.mjs` | Provider failure warning text and focus |
| `image-count-stepper.mjs` | Count stepper presence and value |
| `linked-references.mjs` | Linked reference survival across delete |
| `linux-menu-shots.mjs` | Menu open proof screenshots only |
| `mask-delete.mjs` | Mask layer delete and version flow |
| `mask-highlight.mjs` | Drop highlight presence and mask signature state |
| `mask-model-switch.mjs` | Mask model switch labels and prompts |
| `mask-pack-models.mjs` | Pack model mask prompt and input flow |
| `mask-ref-lists.mjs` | Mask reference chip lists |
| `mask-ref-remove.mjs` | Mask reference removal |
| `mask-ref-replace.mjs` | Mask reference replace and paste |
| `mask-stream.mjs` | Mask stream handles and version flow |
| `minimax-h3-max.mjs` | Model option values and picker rows |
| `muse-video-2.mjs` | Video model option values |
| `option-chip-tooltips.mjs` | Tooltip text content |
| `pack-install.mjs` | Node pack install flow and messages |
| `pending-static-images.mjs` | Pending layer visibility and animation state |
| `price-display.mjs` | Price text and discount formatting |
| `price-pending.mjs` | Pending price and spinner states |
| `queue.mjs` | Tool queue order and status |
| `seed-ui.mjs` | Seeded generation outcomes |
| `seedance-2-6.mjs` | Video model option values |
| `selection-upscale-close.mjs` | Selection bar close behavior |
| `selection.mjs` | Selection actions and pending tile state |
| `settings-draft.mjs` | Settings draft save and restore |
| `tool-card-parity.mjs` | Card field parity in the DOM |
| `tool-escape.mjs` | Escape key behavior |
| `tool-options.mjs` | Option isolation API payloads |
| `tool-placeholder.mjs` | Placeholder lifecycle |
| `tool-progress.mjs` | Progress visibility state |
| `tool-reference.mjs` | Reference routing and focus |
| `tool-registry.mjs` | Tools registry API and menu labels |
| `tool-run-history.mjs` | Tool run history and version flow |
| `tool-upload-models.mjs` | Upload input preview and clean up flow |
| `upscale-result-size.mjs` | Result size labels and values |
| `video-card-hover.mjs` | Card hover action behavior |
| `video-run-media.mjs` | Run overlay media playback and visibility state |
| `workspace-island-fade.mjs` | Focus-visible and scroll container behavior |
