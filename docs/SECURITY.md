# Security

## 1. Scope

Single user, local app on macOS, Windows and Linux. It is not a server for a network and must not be exposed through a proxy, tunnel or port forward.

## 2. Assets

| Asset | Where it lives |
|---|---|
| OpenRouter keys | macOS Keychain, Windows Credential Manager, Linux Secret Service, or `secrets.json` when local file storage is chosen (0600 on macOS and Linux, current-user ACL on Windows); Linux without a keyring asks before using the file |
| R2 credentials | Same as above |
| Custom endpoint tokens | Same keychain or `secrets.json` entry as keys, one compact JSON map `CUSTOM_ENDPOINT_TOKENS` |
| Prompts and media | `~/.unplatform-ai` and requests to OpenRouter or R2 |
| Generated videos | `~/.unplatform-ai/videos` |
| Mask PNGs | `~/.unplatform-ai/masks` for the prompt draft and `edits/<record-id>/` for version masks, app-owned files |

## 3. Threats and controls

| Threat | Control |
|---|---|
| A website calls the local API (CSRF, DNS rebinding) | Host allowlist (`127.0.0.1`, `localhost`, `::1`), `sec-fetch-site` and origin checks on writes, JSON content type required |
| A website frames or embeds the app | `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `Cross-Origin-Resource-Policy` on API routes |
| Another local program calls the API | Per-launch token from a 0600 file in desktop mode, or a browser token minted at boot and stored at `$STORAGE_ROOT/browser-session` (0600). Then an HttpOnly, SameSite=Strict cookie checked on every route except health and session |
| Another OS user reads app data | Data folder created with mode 0700 on macOS and Linux. Windows relies on the user profile ACL because 0700 has no meaning there. `secrets.json` is 0600 on macOS and Linux and uses a current-user ACL on Windows, and is only used when the user chooses local file storage or confirms the Linux fallback without a keyring. |
| Keys leak into the page or logs | Secrets stay server-side, status exposes only the last four characters, logs name keys but never values or presigned URLs |
| Path traversal in media or folder routes | `safe-path` resolution under the allowed root, UUID ids. Export routes write only to a path or folder from the native save dialog, desktop only, after an absolute path check, a real directory check, and symlink and non-file rejection. Copies are exclusive, and a single-file export overwrites only a path the server save dialog returned in the last 10 minutes, once. A single image export uses the same dialog, and its target must keep the stored file extension and be one of png, jpg, jpeg or webp. |
| The webview gains native powers | Dialog, notification and opener permissions. The opener allows `https://openrouter.ai/*`, `https://dash.cloudflare.com/*`, `https://github.com/jefoce/unplatform-ai` and `https://github.com/jefoce/unplatform-ai/*`, `https://spdx.org/*` and `https://unplatform.app/*`, plus the bundled `$RESOURCE/THIRD_PARTY_NOTICES.md` and `$RESOURCE/LICENSE` files. Ten app commands are allowed through the app manifest: `update_info`, `update_check`, `update_install`, `update_set_auto`, `update_open_release`, `log_client_error`, `choose_export_path`, `choose_export_folder`, `clipboard_write` and `open_third_party_licenses`. The last one resolves the bundled archive itself, writes the decompressed text into the app cache and opens that path, so the webview never supplies a path. A runtime capability grants the sidecar origin only, for the exact bound port. The page has no `updater:*` or `process:*` permission. |
| A provider-supplied URL reaches an internal service | `safeFetchProviderUrl` accepts https only, an exact host or subdomain of `provider.contentHosts` (`openrouter.ai`), then resolves the host and rejects loopback, private, link-local, CGNAT, multicast and unspecified addresses. At most 3 redirects, each checked again. |
| A tampered Node runtime at build | Pinned source checked against NODE_SHA256 in scripts/node/versions.env, the official binary fallback is checked against SHASUMS256.txt |
| A tampered ffmpeg source at build | Pinned SHA-256 per archive, a nonfree guard on the profile, `scripts/ffmpeg/verify.sh`, and the three source archives attached to every release. Sources are also published in a public GHCR package. |
| A tampered sidecar artifact | Sidecars come from public GHCR packages. Only this repository's token can push, every pull verifies the binary sha256 against manifest.json and runs scripts/ffmpeg/verify.sh or scripts/node/verify.sh. Existing tags are not overwritten unless force_rebuild_sidecars is set. |
| A tampered prebuilt sidecar in staging | The extracted binary is chmod +x, its manifest sha256 is checked, and verify.sh runs before packaging. Native packages are copied whole and ad-hoc signed on macOS. |
| A tampered update or a downgrade | `latest.json` comes over HTTPS and is not signed, but each installer carries a signature checked against the embedded public key. A changed manifest can only point at files that fail the check. The plugin installs only a newer version. `UPAI_UPDATE_ENDPOINT` changes which manifest is read, never the key. |
| Reference images leak location or camera data | Every image is re-encoded before sending and EXIF metadata is dropped |
| Provider content checks | Prompts and references go to OpenRouter and the model provider, which run their own content checks. Seedance blocks realistic faces. Nothing is sent before Generate. |
| Remote media links leak | Presigned links are short lived and scoped to one object, 2 h by default |

The webview never receives key material. In desktop mode the Node server asks the Rust shell for secrets over stdin/stdout, so keychain calls happen in the signed app process. Local file storage on every OS uses mode 0600 on macOS and Linux and a current-user ACL on Windows. Before reading saved keys the app probes keychain access silently, names only, and asks for access or shows the denied panel in Settings when it is needed.

The mask PNGs under `STORAGE_ROOT/masks` and `edits/<record-id>/` are local app-owned files, readable only through the local API. A guide image is rendered from the user's own source image and masks. Neither leaves the device except as part of a generation the user asked for, where the guide goes to the chosen provider as one reference and a native mask goes with the source.

The app CSP is built once in `src/lib/csp.ts` (`buildAppCsp`). `src/proxy.ts` attaches it with a fresh nonce per document, and `tauri.conf.json` repeats the same policy for the splash page.

## 4. Custom endpoints

- Origin pin. A saved `baseUrl` is reduced to scheme, host and port. Every request is built from that origin. Redirects are refused. The caller abort signal and a timeout are combined.
- http and LAN are allowed only for a saved origin. Custom API requests use `customRequest`, pinned to the endpoint origin, and never `safeFetchProviderUrl`. A custom media URL from `job.urls` is downloaded through `safeFetchProviderUrl`, so it must be https and resolve to a public address. The protocol content route is pinned to the endpoint origin.
- Tokens. Every endpoint token is stored together as one value, `CUSTOM_ENDPOINT_TOKENS`, a compact JSON `{ endpointId: token }` map. It is one keychain value like the rest and shares the 2048 byte cap. A save above the cap shows "This value is too long. The limit is 2048 characters." The UI shows the last four characters. The value is never logged.
- Keychain layout. macOS and Linux keep one keychain item, `secrets`, with every name in one JSON map, and the app caps no item there. Windows Credential Manager rejects a blob above 2560 bytes, so each name is its own item on Windows. Every value is capped at 2048 bytes on write and on read. Migration runs on the first read: macOS and Linux merge leftover per-name items into the single item after a verified read-back and then delete them, Windows copies the old single item into per-name items and drops it only when every write worked. A corrupt item is an error, never an empty map, and a later save never overwrites it. An oversized per-name item is also an error, and one failed per-name read fails the whole read.
- Uploads. Custom video and audio go to the pack `/api/v1/uploads` with a HEAD dedupe and the health size cap and quota. Images and frames stay data URLs. Custom endpoints never use R2.
- Pack peer policy. A loopback peer is always accepted. A LAN peer needs `allow_lan`, or `allow_remote` plus a token. A public peer needs `allow_remote` plus a token. The 403 text names the fix.
- Delete. Deleting an endpoint removes its token and cached model list. Non-final jobs fail with `upai:endpoint_removed`. No cancel call is sent.
- Trust. The endpoint receives prompts and reference bytes. Add only a machine you trust. A malicious endpoint can return arbitrary media. Images are size and media-type checked, and video is probed before it becomes the file.

## 5. Updates

`latest.json` comes over HTTPS from GitHub and carries one signature per installer. It is not itself signed. The shell checks the downloaded installer against the Ed25519 public key embedded in `tauri.conf.json`, so a changed manifest can only point at files that fail the check. The plugin installs only a version newer than the running one. A download that fails the check is rejected, and the update stops the server and restarts the app. An install that fails also stops the server. The shell then clears the stop flags, starts the sidecar again and waits for it to report ready before the UI receives the error, so the app stays usable on the current version. The raw installer error goes to the desktop log, the UI shows one plain line, and a failed restart is appended to that line. `UPAI_UPDATE_ENDPOINT` changes which manifest is read, never the key.

The private signing key lives only in the GitHub secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` and in the owner's password manager. It is never in the repo or on a build runner outside a release job.

A lost or leaked key cannot be replaced for an installed app, because the embedded public key is fixed at build time. Every user must then reinstall by hand from the Releases page. Keep a backup of the key.

## 6. Model downloads

Built-in tools fetch their weight archives from GitHub releases on first use. The request runs in the server, never in the webview.

- HTTPS only. A download or redirect URL may use `https:` only on `github.com`, `release-assets.githubusercontent.com` or `objects.githubusercontent.com`. Any other host fails with kind `host`.
- Pinned content. Each model pins `archiveSha256` and `archiveBytes` next to its release URL in `src/core/models/builtin-models.ts`. The bytes cannot move without failing the hash and byte checks.
- Verified bytes. The body streams through sha256 and a byte count. A size mismatch fails with kind `network`. A hash mismatch deletes the part file and fails with kind `checksum`.
- Resume. Bytes go to `<name>.part` and a new attempt asks for `Range: bytes=<size>-`. A response that is not 206 restarts the file from zero.
- Free space. Before the first byte the server requires twice the total model bytes free on the models disk. A full disk fails early with kind `no-space`.
- No credentials. The app sends no token. A URL, a response header or a weight never reaches a log. A failure names the model id and the file path only.
- Compromise. The weights are native ONNX graphs that onnxruntime loads into the app process. A malicious file that passes the pinned hash needs the maintainer GitHub account to replace the release asset first. Treat a model change like a code change: read the diff, record the new hash and byte count, and keep the license link.

The download state is `absent`, `downloading`, `verifying`, `installed` or `failed`. Cancel aborts the request and removes the part file. Deleting a model removes its folder.

## 7. Known limits

- The app is ad hoc signed. macOS can show Keychain prompts again after a rebuild or update, and Gatekeeper needs the first-open bypass. A Developer ID signature is planned. See [DEVELOPMENT.md](DEVELOPMENT.md).
- The session cookie is host-only (no `Domain`), `HttpOnly` and `SameSite=Strict`. `Secure` is omitted because the origin is plain http on `127.0.0.1`, so the cookie cannot leave the host. The token travels in the URL fragment, which browsers never send, then a page POSTs it to `/api/session` and replaces the URL with `/`.
- Browser mode mints a token at boot, stores it at `$STORAGE_ROOT/browser-session` with mode 0600, and prints the session URL on every start. A restart keeps the same cookie. Any local process that can read that file or the output can use the token. Use browser mode for development only.
- Presigned R2 links work for anyone who has the URL until they expire. The app never logs them, but a copied URL is a valid read for the link lifetime.
- If Linux has no keyring service, saving a key asks before falling back to `~/.unplatform-ai/secrets.json` with mode 0600, and Cancel never writes. Local file storage can also be chosen in Settings > Keys on any OS. The file is not encrypted, so any process running as the user can read it. macOS and Windows keep keys in their system keychain unless the user chooses a file.
- The R2 token can read and write the configured bucket. Create a token scoped to that bucket only.
- Custom endpoints over plain http are unencrypted on the LAN. Use a token and a trusted network.
- Custom endpoint tokens share the same keychain or file protection as provider keys.
- 0.5.1 read a `secrets` keychain item longer than 2048 bytes as missing, so the next save replaced the other names with the one being written. Those values are gone and must be entered again. 0.5.2 reads an item of any size.

## 8. Reporting

Security problems: use GitHub private vulnerability reporting (Security tab, "Report a vulnerability"). Normal bugs: open an issue. Do not include keys, account ids, presigned URLs or private media in the report.
