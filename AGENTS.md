# AGENTS.md

Rules for coding agents working in this repo. Setup, scripts and how-tos are in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Before saying done

```bash
pnpm typecheck && pnpm lint && pnpm deps && pnpm format:check && pnpm knip && pnpm test && pnpm build
```

- Run `pnpm e2e --changed` before committing an item. Merge checks and the final HEAD use the full suite.
- Also run `pnpm desktop:build` and `pnpm smoke` when touching `src-tauri`, `scripts/`, `next.config.ts` or anything the sidecar loads.
- Before reporting that a UI change works or that a UI bug exists: `rm -rf .next`, check in `pnpm dev`, and rebuild the desktop bundle for desktop checks. A stale cache already caused one false bug report.
- Report what was verified and what was not. Measured numbers say "measured", guesses say "estimate".

## In the opencode sandbox

Agents run shell commands in a macOS sandbox. These things work differently there:

- `pnpm desktop:build` stops at the DMG step (`hdiutil` cannot run in the sandbox). Build the app with `pnpm tauri build --bundles app`, then pack it with the `dmg_pack` tool. That DMG is plain UDZO, not the styled ULMO release image, so its size is not comparable to `scripts/size-baseline.json`. Report the release DMG and `pnpm size:report` as not verified.
- Desktop checks in the real app window: `pnpm desktop:test-build`, then the `app_test` tool and `node ~/.config/opencode/scripts/app.mjs help`. Needed for `src-tauri` changes, WebKit-only bugs, file dialogs, clipboard and restarts.
- Chrome cannot start in the sandbox. Run e2e against the harness Chrome: `E2E_CDP_PORT=9222 node tests/e2e/run.mjs ...`.
- Temp files go to `$TMPDIR`, never into the repo or `~/.cache`.
- Never install dependencies. The sandbox can't write some package files (`lib0` ships a `.vscode` folder), so an install fails halfway and leaves `node_modules` half rewritten. In November 2026 every `pnpm <script>` reinstalled 720 packages before running, filling swap and SSD writes for minutes per command. If `node_modules` looks wrong or `ls node_modules | grep pacquet-stage` prints anything, stop and ask the user to run `pnpm install --frozen-lockfile` outside the sandbox.
- `pnpm-workspace.yaml` sets `verifyDepsBeforeRun: false`, so scripts never install first. Keep it. Don't use `corepack pnpm`.
- One heavy command at a time per agent: `pnpm test`, `pnpm build`, `tsc`, `tauri build`, `pnpm smoke`, `pnpm engines:smoke` and e2e never run in parallel tool calls. In parallel rounds, run vitest with `--maxWorkers=2`, and run e2e only through `scripts/e2e-serial.mjs`.
- `E2E_SHARDS` sets the file groups per e2e width, default `3`, `1` disables sharding. `pnpm e2e` holds the single cross-worktree lock, so never run two `pnpm` or `vitest` commands at once.
- `pnpm engines:smoke` loads every built-in model and peaks near 12 GB. Run it alone, never next to a build or a test run.
- The machine also holds a 48 GB RAM disk and sometimes a local model server. If a command runs much longer than usual, stop it and report it instead of retrying.

## Git

- Work on the branch named after the next version, without `v` (`0.1.1`). Create it locally if it does not exist. Never commit to `releases`.
- The first commit on a new branch bumps the version in `package.json`, `src-tauri/Cargo.toml` and `Cargo.lock`, and opens `## X.Y.Z - unreleased` in `CHANGELOG.md`. Replace `unreleased` with the date in the last commit before the PR.
- Commit message: `TYPE: X.Y.Z Message`, where X.Y.Z is the version of the current branch. Optional description after a blank line. No task ids or review ids.
- Message completes "If applied, this commit will ...", imperative mood, no trailing period.
- Types: FIX (bug or security fix), FEAT (user-facing feature added or removed), CODE (internal change invisible to users, refactors, build and CI included), PERF (performance), DOCS (documentation and user-facing text), STYLE (formatting only), TEST (tests). `tests/commit-types.test.ts` rejects any other type.
- Examples: `FEAT: 0.2.0 Show unavailable models as disabled`, `CODE: 0.2.0 Move lock to server/sync`, `STYLE: 0.2.0 Add braces and blank lines`.
- One commit per item. Bulk tool runs get their own commit, usually STYLE.
- The pull request and its squash commit stay titled `X.Y.Z` (the release workflow depends on it).
- Before 1.0: patch for fixes only, minor for features, behavior changes or file format changes. Propose the bump in the report.
- Never push, force push, tag, create releases, open pull requests or change remotes unless the user asks for that exact action in the current message.
- Before saying done: `git status` is clean except untracked review files, and the report lists the branch and commit hashes.

## Changelog

- Compare the section against the previous release, not earlier builds of the current version. "Fixed" lists only problems a previous-release user could hit.
- One bullet per user-visible feature. No follow-up bullets ("works again", "now also", "is faster") for things that did not exist in the previous release. Merge them into the feature bullet, or drop them.
- Describe the final state at the release commit, not the history.
- Group "Added" by area with a bold lead word. Keep the previous release's plain style: short sentences, no internal names, no file or commit ids.
- Internal work (tests, CI, scripts, refactors, the e2e harness) is not listed unless users notice it (speed, size, stability).

## Hard rules

- No `process.env` reads of key values outside `src/server/secrets`. Use `getSecret()` after `awaitSecrets()`.
- No `@tauri-apps/*` imports outside `src/lib/platform/desktop.ts`.
- Every API route calls `assertLocalRequest` before work. Only health, session and the signed mock remote reads (GET and HEAD) opt out, and only of the session check.
- Never log secrets, full keys, presigned URLs or account ids. Status may show the last four characters.
- `src/core` imports nothing from `server`, `features` or `lib`.
- Bounds and tunables live in `src/core/constants.ts`, the timeline's in `src/core/editor/limits.ts`. Docs tables are tested against them.
- Model data lives in `src/core/presets/{video,image}/<family>/<model>.ts`. No code outside `src/core/presets` branches on a preset id, slug, title or family. Lint enforces it.
- Error texts and hints describe the current model only. Never suggest a specific other model.
- Change a preset only with a source link (provider docs or a real-key test) in the commit message and in a comment next to the value.
- Do not add a dependency for something the stdlib or an installed package already does.
- Never run `pnpm build` and `pnpm desktop:build` or `tauri build` at the same time. Both write `.next`, and the desktop build holds `.desktop-build.lock` so `next build` and `next dev` refuse while it runs.
- Never delete outside `STORAGE_ROOT`. Never use recursive rm.
- No focus rings. Keyboard focus uses the `:focus-visible` hover UI, never `focus-visible:ring-*`. Mouse clicks do not leave buttons focused (`usePointerBlur`), and menus return focus to the trigger only on keyboard close.

## Mock first

- `OPENROUTER_MOCK=1` for any change that touches generation. Mock jobs cost nothing and cover pending, in progress, completed and `[fail]`.
- `REMOTE_MOCK=1` replaces R2 locally.
- One suite: `pnpm vitest run tests/your-file.test.ts`.
- Real-key runs only when asked. Say which preset, settings and inputs were used.

## TypeScript

- No `any`. Use `unknown` plus a zod schema or a type guard.
- Data from outside (OpenRouter responses, request bodies, JSON files on disk, localStorage) is parsed with zod. Types come from `z.infer`, never hand-written next to a schema.
- Stored JSON changes are additive: new fields are optional or have a zod default. No version fields. The first breaking change adds `schemaVersion: 2` (files without it are version 1) and a migration next to the schema.
- One type per API shape, in `src/core`, imported by both the route and the client. No copies of a response type in a component.
- Flat object types. One level per object type. Every nested shape gets a name. Owner-prefixed when the part belongs to one owner (`RecordJob`, `RecordOutput`), shared when the shape repeats (`PixelSize`, `FrameSlots`, `MediaKindCounts`). Width and height pairs use `PixelSize`. No inline `z.object` inside another schema. Tests are exempt.
- `satisfies` for literal config objects (presets, tables). `as const` for fixed lists.
- Never `enum`. A string union that is validated, iterated, stored, or sent over HTTP or IPC comes from one `as const` array: `export const MEDIA_KINDS = ['image', 'video', 'audio'] as const`, then `export type MediaKind = (typeof MEDIA_KINDS)[number]`, and `z.enum(MEDIA_KINDS)` in schemas. A union used in one file only stays inline (`type VignetteScope = 'card' | 'media'`). A DOM or JSON string becomes a union value only through a guard built on the array, never `as`.
- No type escape hatches. Name the part (`RecordJob`, `PresetIcon`) instead of indexed access (`X['key']`). Name a `ReturnType` once (`type IntervalId = ReturnType<typeof setInterval>`). No pure type aliases that only rename another type. `(typeof LIST)[number]` and one named deriving alias stay allowed.
- Ternary only as `const name = test ? a : b`. The test is one simple check, branches are plain values. Never render JSX through a ternary: use `&&`, an early return, or a component variable (`const Icon = isOn ? A : B`).
- Boolean variables and params start with `is`, `has`, `can`, `should` or `did`. Types are PascalCase. Module constants are UPPER_CASE or camelCase.
- Zod schema constants keep PascalCase names (`QuerySchema`), even though other module constants are camelCase or UPPER_CASE.
- Required props and fields stay required. Do not make a value optional and then guard against undefined downstream.

### Value checks

Use `lodash-es` predicates instead of raw comparisons:

| Check                                 | Use                     | Not                                                       |
| ------------------------------------- | ----------------------- | --------------------------------------------------------- |
| null or undefined                     | `isNil(x)`, `!isNil(x)` | `x == null`, `x != null`, `x === undefined`, `x === null` |
| empty array, string, object, Map, Set | `isEmpty(x)`            | `x.length === 0`, `Object.keys(x).length === 0`           |
| string                                | `isString(x)`           | `typeof x === 'string'`                                   |
| boolean                               | `isBoolean(x)`          | `typeof x === 'boolean'`                                  |
| function                              | `isFunction(x)`         | `typeof x === 'function'`                                 |
| plain object                          | `isPlainObject(x)`      | `typeof x === 'object' && x !== null`                     |

Traps, do not use these:

- `isEmpty` on numbers or booleans. It returns `true` for every number.
- `isNumber`. It returns `true` for `NaN`. Use `Number.isFinite(x)`.
- lodash `isFinite` under its own name. It reads like the unsafe global. Use `Number.isFinite`.
- `isNil(window)`. An undeclared global throws. Keep `typeof window === 'undefined'` for SSR guards.

Still fine: `?.`, `??`, and `Boolean(x)` on the left of `&&` in JSX.

`isPlainObject` does not narrow the type. Where narrowing is needed, use one typed guard in `src/core/guards.ts` (`isRecord`) and import it. No local copies.

### Parameters

- Up to 2 arguments: positional.
- 3 or more: one object named `params` with an exported or local `interface <Name>Params`. Destructure on the first line of the body, never in the signature.

```ts
interface CopyUniqueParams {
  source: string
  dir: string
  base: string
}

async function copyUnique(params: CopyUniqueParams): Promise<string> {
  const { source, dir, base } = params
  // ...
}
```

- Components follow the same rule with `props`: `function HistoryRow(props: HistoryRowProps)`, then `const { record } = props` on the first line.
- Hooks with 3 or more inputs take `params` too (`useVideoState(params)`).
- Exceptions: callbacks with a fixed signature (event handlers, `map`/`filter`/`reduce`, zustand `set`, `Array.sort`), route handlers (`request`, `{ params }` from Next), and tiny private helpers where the call reads like math (`clamp(value, min, max)`).

## Modules

- No re-exports. Import from the module that defines the symbol.
- `src/lib/api` is the only place an API URL is written. Components and hooks call those functions.
- `src/server/jobs` never reads an HTTP status code and never branches on a provider name to handle an error. Errors branch on `ProviderError.kind`. `record.provider === 'custom'` is allowed only for what custom endpoints alone have: a removable endpoint, endpoint health, result cleanup, limits and zero cost.
- Every feature folder has one row in the table below. Two features never import each other, not through different files either. `tests/feature-graph.test.ts` checks both.
- Feature direction, where an arrow means "may import":

| From                       | May import                                                                                           |
| -------------------------- | ---------------------------------------------------------------------------------------------------- |
| `src/app`                  | `features/studio`, server route helpers                                                              |
| `features/studio`          | every feature                                                                                        |
| `features/history`         | `generator`, `image-generator`, `models`, `viewers`, `preview`, `player`, `scene`, `shared`, `tools` |
| `features/tools`           | `media-picker`, `preview`, `shared`, `models`                                                        |
| `features/generator`       | `media-picker`, `preview`, `settings`, `shared`, `tools`                                             |
| `features/image-generator` | `generator`, `media-picker`, `preview`, `shared`, `tools`                                            |
| `features/scene`           | `generator`, `image-generator`, `media-picker`, `player`, `shared`, `tools`                          |
| `features/workspace`       | `generator`, `history`, `scene`, `settings`, `shared`, `tools`                                       |
| `features/viewers`         | `generator`, `image-generator`, `preview`, `shared`                                                  |
| `features/media-input`     | `generator`, `image-generator`, `media-picker`, `shared`                                             |
| `features/media-picker`    | `preview`, `player`                                                                                  |
| `features/preview`         | `player`                                                                                             |
| `features/settings`        | `models`                                                                                             |
| `features/models`          | nothing in `features`                                                                                |
| `features/player`          | nothing in `features`                                                                                |
| `features/editor`          | `generator`, `media-picker`, `models`, `shared`, `tools`                                             |
| `features/updates`         | nothing in `features`                                                                                |
| `features/shared`          | nothing in `features`                                                                                |
| `features`, `ui`           | `lib`, `core`, `ui`                                                                                  |
| `lib`                      | `core`                                                                                               |
| `core`                     | packages only                                                                                        |

## Shared helpers

Search here before writing a helper. One of these covers the case. Extract a new one only at the second real use.

- `useBoolean` (`src/lib/use-boolean.ts`): boolean state with `value`, `set`, `on`, `off`, `toggle`.
- `useAsyncAction` (`src/lib/use-async-action.ts`): one async action at a time, exposes `isRunning`.
- `useDebouncedValue` (`src/lib/use-debounced-value.ts`): debounced copy of a value.
- `toastError`, `copyText` (`src/lib/notify.ts`).
- `messageOf` (`src/core/errors.ts`): message of a caught value.
- `isNonEmptyString` (`src/core/guards.ts`): non-empty string guard.
- `isOneOf` (`src/core/guards.ts`): guard for a value in a `const` list.
- `withQuery` (`src/lib/api/query.ts`): URL with query params, nil and empty values skipped.
- `joinWords` (`src/core/text.ts`): "a, b, and c" or "a, b, or c".
- `formatAgo` (`src/lib/format.ts`): short relative age from an ISO string and a clock.
- `useNow` (`src/lib/use-now.ts`): shared 1 s clock, paused while the page is hidden.
- `isOwnEvent` (`src/lib/events.ts`): true when an event started inside the element, not in a portal.
- `createTtlCache` (`src/server/sync/ttl-cache.ts`): `globalState` TTL cache.
- `createLimiter` (`src/server/sync/limiter.ts`): at most `max` tasks at once per key, with an optional abort for waiting ones.
- `submitCustomJob` (`src/server/providers/custom/submit-job.ts`): the only way to create a job on a custom endpoint.
- `attachedOutputId` (`src/core/media/attached-output.ts`): attached upload of one output version.
- `pickerGuard`, `runOutputOnce` (`src/features/media-picker/picker/picker-run.ts`): late picker work acts only on its own picker.
- `settings::update` (`src-tauri/src/settings.rs`): the only writer for `desktop.json`, under one lock.
- `Dict`, `HasId` (`src/core/utility-types.ts`), `UploadsById` (`src/core/api/uploads.ts`).

## Product rules

Rules the user keeps retesting. Each line names the owner that enforces it.

### Opening and closing

- Reuse, Edit mask and Reference close the viewers (`closeViewers`).
- Escape only closes or cancels, it never starts or saves a run (`useMaskCancelGuard`, dialog close).
- Clicking a History card opens that card (`HistoryTile`), never a cached viewer.

### Reuse and Reference

- Reuse loads the record's own input, mask included when the input had one (`applyReuseImageInput`).
- Reference adds to the active bar within the model's free slots (`addReferenceToActiveBar`).
- In tool mode, paste and drop replace the tool source (`setToolInput`).

### Versions

- `stageVersionIdOf` is the one source of the version a run stages.
- Numbering numbers every row, Full output included, right after its Mask edit (`flattenVersionTree`).
- The Original has no delete action (`editDeleteRules`, `canDelete` is false when `parentId` is null).
- The row order is label, Cover, edit, delete, cover button (`EditStripRow`).
- The Full output is a real numbered version right after its Mask edit, drawn as an indented child row (`flattenVersionTree` with `isChild`).

### Runs

- Only `queued`, `waiting`, `running` and `saving` are active (`isRunActive`).
- A run shows progress where its result will land, never on the tool panel (`tool-progress`, active-run overlay).
- An edit of an existing record adds no new History card (`tool-new-item`).

### Prices

- One formatter per concept (`formatPrice`, `formatPriceEstimate`, `fromPrice`).
- Unknown is never `$0` (`formatEstimate`, `formatPriceEstimate`).
- Discounts read the same everywhere (`formatPrice`).
- Every model states "from" (`fromPriceText`).
- A picker row shows one price, the final only. The Model card keeps the struck list rate and the % off chip (`ModelImagePrice`, `ModelVideoPrice`, `ModelPicker`).
- `≈` only for a real estimate, token pricing or a fallback rate. An exact per-second rate times a known duration is exact (`videoFormulaIsApproximate`, `isApproximate`).

### Mask

- Capability and transport live in `src/core`, and the server recomputes them (`canTakeMask`, `maskTransportForPreset`, `maskTransportFor`).
- Never a silent downgrade (`maskTransportFor` fallback, the model switch warning).
- The composite rules are colour match, change-aware region, feather and multi-band blend (`src/server/tools/mask/composite.ts` composite).

### Depth

- Depth maps are content-only. Crop the letterbox to the content rectangle before any resize, one content-map helper for image, video, Blur and the Blur preview (`blur-background` `content.mjs` `cropMap`, `upsampleDepth`).

### Models

- Tool-role models appear only in tools (`isToolModel`, `generation-models`).
- A deprecated preset swaps to its successor with a toast (`followSuccessorId`, `resolveReuseModel`).

### e2e

- One polled read per check (`driver.waitFor`).
- Every UI fix gets a screenshot the orchestrator opens (`captureDpr2`).
- Visual geometry is measured on pixels (`getBoundingClientRect`).
- A rim geometry change needs a baseline crop compare (`tools/tool-mode-action-geometry`, the liquid-shape baseline `8e86a8bba`).

## React

- Function components and hooks only.
- One public component per file. The file name matches it. A private component may stay beside its only parent while it just renders props, with no hooks (`local/one-public-component`).
- Files stay near 200 lines. Split by behavior that changes on its own, never by line count or squeezed formatting.
- `'use client'` only in files that use state, effects, browser APIs or event handlers.
- Props type is `interface <Component>Props`. Export it only when another file uses it.
- zustand: always subscribe with a selector, `useStore((state) => state.x)`. Never `useStore()` for the whole store.
- Server data goes through SWR with keys from `src/lib/api/swr-keys.ts`. No `fetch` inside `useEffect` for data SWR can own.
- Browser storage only through `src/lib/local-store.ts` (try/catch plus zod). Never `localStorage` directly. zustand `persist` is the one allowed exception, and only with a zod `merge` that keeps the current state on parse failure.
- Toasts (`sonner`) only in `src/features` and `src/lib/notify.ts`. `src/core` and `src/server` never show UI.
- Icon-only buttons have `aria-label`. Decorative lucide icons have `aria-hidden`.
- Card and row click handlers start with `isOwnEvent(event)`. Portal content (menus, popovers, dialogs) bubbles through React.
- `local/inline-hook-callbacks` flags a `const` function used once by one hook. Moving a function that captures nothing to module level, and keeping the name when it is used twice, are conventions.

```tsx
const deletion = useAsyncAction(async () => {
  await deleteGeneration(record.id)
  toast.success('Deleted')
  props.onDeleted?.()
})
```

- Hook results stay objects (`deletion.run`, `deletion.isRunning`), not tuples.

### Event handlers

- Props that take a callback are named `on<Action>`: `onOpen`, `onCancel`, `onDeleted`.
- A callback prop passed down stays `props.onAction` at the use site: `onClick={props.onClose}`. Never destructure it just to pass it along, never rename it.
- A function created in the component (arrow, `function`, `useCallback`, `useEffectEvent`, `debounce`, `throttle`) and passed to an `on*` prop is named `handle<Action>`: `handleDownload`, `handleSelect`, `handleOpenChange`. Use the action, not the DOM event: `handleDelete`, not `handleClick`.
- An existing function (setter, store action, `video.togglePlay`, `props.onX`, an import) is passed directly. No alias constant.
- A member callback (`deletion.run`, `confirmDialog.on`) is passed directly (`onClick={deletion.run}`), with no wrapper constant.
- Destructure a callback only when every use sits inside a hook callback (`useCallback`, `useMemo`, `useEffect`, `useLayoutEffect`, `useInsertionEffect`, `useEffectEvent`, `useImperativeHandle`), where `props.onX()` would make the whole `props` object a dependency: `const { onSelect } = props`.
- Name a store selection after the action: `const clearSelection = useSelectionStore((state) => state.clear)`, then `onClick={clearSelection}`.
- Never inline a function in JSX. Every created `onX` gets a named `handle<Action>`. A row that needs the item receives it as a prop and defines `handleSelect` inside. Do not write curried `handleSelect(id)` factories.
- No arrow or function values as object properties inside components. Name the function and pass it by reference. Arrows passed as call arguments (`useEffect`, `.map`) stay.
- `react/jsx-handler-names` is off. `local/callback-props` checks that a callback prop passed in JSX from `props` is named `on<Action>`.
- A store selection named `handle*` fails `local/callback-props`.

### useCallback and useMemo

- No React Compiler, so `useCallback` only helps when identity matters. Use it when:
  1. The function goes to a child wrapped in `memo()`.
  2. The function is in a dependency array (`useEffect`, `useMemo`, another `useCallback`).
  3. A custom hook returns the function. Consumers may put it in their deps.
  4. The function goes to a third-party hook or component that documents a stable identity requirement.
- Plain `const handleX = () => ...` is the default. `jsx-no-bind` is off, the inline-function selector bans only inline JSX functions. `react-hooks/exhaustive-deps` catches missing deps in cases 2 and 3.
- Same rule for `useMemo`: objects or arrays passed to a `memo()` child or a dependency array, and calculations measured as slow. Not for cheap values.

### Conditional rendering

- Render-or-nothing uses `&&`, not a ternary with `null`:

```tsx
{
  record.favorite && <HeartButton record={record} />
}
```

- `&&` needs a boolean on the left. A number or string uses `> 0` or `Boolean(x)`. Never `!!`.

```tsx
{
  selected.length > 0 && <SelectionBar records={records} />
}
{
  Boolean(poster) && <img src={poster} alt="" />
}
```

## UI building blocks

- Before writing a new component, hook or helper, search `src/ui`, `src/ui/form`, `src/lib` and the feature folder. Reuse it, or extend it with a variant.
- New buttons, popovers, modals, tooltips, sliders and fields use `src/ui`. A raw `<button>` is fine only for overlay icon controls that share one class constant.
- Single-choice pickers close on pick. Multi-toggle panels (Filter) stay open until click outside or Escape.
- `<img>` is correct for posters and thumbs from `/api/thumbs` and `/api/media` (already sized by the server). Keep the eslint-disable with its reason. Do not switch them to `next/image`.

## Styling

- Tailwind v4 with tokens from `@theme` in `src/app/globals.css`. Merge classes with `cn()` from `src/lib/cn.ts`.
- Scale first. Tailwind v4 has a number class for every multiple of 4 px (`max-h-50` = 200 px, `w-70` = 280 px). Never write `[Npx]` when a scale value exists.
- Token second. A value that repeats, or that has a meaning (panel width, card radius, a breakpoint), goes into `@theme` in `src/app/globals.css` and is used by name:
  - `--spacing-<name>` gives `w-<name>`, `h-<name>`, `p-<name>`, `gap-<name>` and the rest.
  - `--radius-<name>`, `--text-<name>`, `--color-<name>`, `--shadow-<name>`, `--breakpoint-<name>`.
- Arbitrary values last, only for what the scale and tokens cannot say: `calc()`, `var()`, gradients, grid templates, and selector variants like `group-has-[...]/card`.
- Radius: `rounded-md` chips and small buttons, `rounded-lg` tiles and inputs, `rounded-xl` media, `rounded-2xl` panels and modals, `rounded-full` round controls. Content painted inside a rounded clip uses `rounded-[inherit]`.
- Colors only through tokens. No `[#hex]`, no `[rgb(...)]`.
- Borders stay solid. `local/no-dashed-borders` rejects `dashed` and `dotted` in `className`. Empty slots use a solid 1px border or the glass control fill.
- A repeated set of classes becomes a component in `src/ui`, or a `*_CLASSES` constant next to its component. Not `@apply`. `@utility` only for things Tailwind has no utility for (scrollbar styling, for example).
- A value used both in JS (inline `style`, measurements) and in classes lives in `src/core/constants.ts` only, and the class side uses the inline style. Do not keep two copies.
- Do not restate defaults (`flex-row`, `static`, `font-normal` on plain text).
- Named groups (`group/card`, `group/player`) when a `group` sits inside another `group`.
- Hidden overlays are not rendered, or are `pointer-events-none`. Nothing invisible may catch hover or clicks.
- On Linux, `backdrop-blur` is disabled globally. A translucent surface that needs blur to read gets a `linux:` background.
- Controls rendered inside a glass surface use `glass-control` for tint and rim, never an opaque fill. Check every new glass container with its nested controls.
- Canvas painting draws the live stroke on a display-size canvas and commits to the full-resolution raster once the stroke ends. Never rasterize the full mask on every pointer move.

## Server

- Every file in `src/server` starts with `import 'server-only'`.
- Route handlers: `assertLocalRequest`, then `safeParse` with zod and `zodError` on failure, then work. Errors go through `errorResponse`. Throw `HttpError` for expected failures.
- Long work never runs inside a route handler. Queue it in `src/server/jobs`.
- Record writes go through the per-record lock (`withLock`). Never read-modify-write a record without it.
- Provider error text is stored raw. Translation to plain words happens at render time (`core/provider-errors.ts`).
- Concurrency caps use `createLimiter` from `server/sync/limiter.ts`.
- `createTtlCache` loaders receive the previous value. `clear()` drops results of loads already running.

## Style

- Terse. Short sentences. No hype, no filler, no em dashes in prose or comments.
- Comments explain why, not what. JSDoc for block docs, inline notes only inside a function.
- Early returns over nested branches. Lookup tables over if/else chains that only return.
- Every `if`, `else` and loop body has braces, single-line bodies included.
- Every arrow function has a block body.
- A block-bodied arrow returns only values. A void call is a statement: `setOpen(true)`, not `return setOpen(true)`. `no-confusing-void-expression` and `no-promise-executor-return` enforce it.
- Blank line before `return`, `if`, `throw` and loops.
- Blank line after every block: after the closing `}` of `if`, loop, `switch` and `try`.
- Blank line around every multi-line statement.
- Blank line before and after every function constant, single-line ones included (`const handleX = () => ...`, `useCallback(...)`, `memo(...)`, `forwardRef(...)`).
- Blank line before functions, types and exports.
- Value constants may group with no blank line between them.
- Do not convert between arrow constants and `function` declarations.
- No blank line at the start or end of a block.
- Formatting is Prettier's. Never hand-format or work around it. Import order is ESLint's (`simple-import-sort`).
- Smallest diff that solves the problem. No drive-by refactors outside the files you touch.
- Fix every rule violation in the files you touch in one pass, not only the line you changed.
- Never squeeze formatting (joined lines, removed blank lines) to hit a line count. Split the file instead.
- Use the package the file already imports. `lodash-es` is available in both trees.
- Never put review item ids (`C6`, `v20`, `L17`, `A1`, `B3`, `K0`) in code, test names, comments, docs or commit messages. Describe the behavior instead. Review ids live only in review files.

## Where to look

| Topic                                                                                                 | Document                                                                                                     |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Setup, scripts, mock modes, desktop build, ffmpeg and Node builds, adding a model, debugging, release | [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)                                                                   |
| Runtime, data model, lifecycle, concurrency, bounds, edge cases                                       | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)                                                                 |
| Threat model and controls                                                                             | [docs/SECURITY.md](docs/SECURITY.md)                                                                         |
| Why a design exists                                                                                   | [docs/DECISIONS.md](docs/DECISIONS.md)                                                                       |
| User-facing behavior                                                                                  | [README.md](README.md)                                                                                       |
| Setup steps for users                                                                                 | [docs/user/OPENROUTER.md](docs/user/OPENROUTER.md), [docs/user/CLOUDFLARE-R2.md](docs/user/CLOUDFLARE-R2.md) |

## Quick map

- Folder and naming convention: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (`2. Code map`)
- Routes: `src/app/api`
- Jobs: `src/server/jobs` (pipeline modules `submit-queue`, `run-submit`, `submit-media`, `submit-record`, `poller`, `download-queue`, `reconcile`, `image-submit-queue`, `image-run`, `image-calls`, `image-reconcile`, `image-outputs`, `image-record`, `tool-queue`, `tool-run-local`, `tool-run-remote`, `tool-reconcile`, `tool-new-item`; helpers sit beside them)
- Repos: `src/server/repos`
- Media: `src/server/media` (`ffmpeg`, `image-data-url`, `image-encode`, `image-files`, `to-data-url`, `preview`, `thumbs`, `compat`), `src/server/remote/remote-cap.ts`
- Presets: `src/core/presets` (one file per model, `index.ts` holds the list)
- History: `src/features/history` (`record-view` helpers, `record-actions`, `selection-store`, `view-store`)
- Validation: `src/core/validation/video.ts`, `src/core/validation/image.ts`
- Provider errors: `src/core/provider-errors/`
- Sync: `src/server/sync` (`lock`, `limiter`, `ttl-cache`)
- Secrets: `src/server/secrets`
- Platform bridge: `src/lib/platform`
- Shared UI: `src/ui`, `src/ui/form`
- Desktop shell: `src-tauri/src`
- Updates: `src-tauri/src/updater.rs`, `src/features/updates`
- ffmpeg build: `scripts/ffmpeg`
- Node build: `scripts/node`
- Workflow helpers: `.github/scripts` (`checksums`, `ffmpeg-sources-tag`, `ghcr-pull`, `ghcr-push`, `release-draft`, `release-version`, `rename-installers`, `sidecar-binary`, `sidecar-key`, `sources-manifest`, `stage-sidecar`, `target-runners`, `updater-manifest`, `upload-release-assets`)
- Composite actions: `.github/actions` (`setup-pnpm`, `sidecar-restore`, `sidecar-publish`)
