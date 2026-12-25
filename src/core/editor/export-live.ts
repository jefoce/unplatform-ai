import { compact, isEmpty, map, range, sumBy } from 'lodash-es'

import { filterPath, seconds } from './export-text'
import { clipAt } from './setting-points'
import type { EditorClip, EditorProject } from './types'

/** Text file the graph reads. The server writes it before the run. */
export interface GraphFile {
  path: string
  text: string
}

/** Files of one render. */
export interface GraphFiles {
  dir: string
  files: GraphFile[]
}

/** The rendered part of a clip, and where its commands go. */
export interface LiveClip {
  project: EditorProject
  clip: EditorClip
  fps: number
  fromFrame: number
  toFrame: number
  out: GraphFiles
}

/** Characters of all command files of one render. More would fill the memory of the server. */
const COMMANDS_MAX = 256 * 1024 * 1024

function addFile(out: GraphFiles, file: GraphFile): void {
  out.files.push(file)

  if (sumBy(out.files, 'text.length') > COMMANDS_MAX) {
    throw new Error('Too many settings move at once for one export. Shorten the clips with points')
  }
}

type FilterOptions = Record<string, string | number>

interface LiveFilterParams {
  filter: string

  /** Options for the clip as it looks at one of its frames. */
  options: (clip: EditorClip, frame: number) => FilterOptions

  /** The options change with the frame alone, also in a clip without points. */
  isTimed?: boolean

  /** Options that stay as they are, such as `enable`. */
  fixed?: string
}

interface LiveFilter {
  step: string

  /** Goes in front of the filter. Empty when nothing changes over time. */
  before: string[]
}

function optionText(options: FilterOptions): string {
  return map(options, (value, key) => {
    return `${key}='${value}'`
  }).join(':')
}

interface CommandParams extends LiveFilterParams {
  target: string
}

/** One line for every option that changes, on the frame where it does. */
function commandLines(live: LiveClip, params: CommandParams): string[] {
  const { clip, fps, fromFrame, toFrame } = live
  const { options, target } = params
  let last = options(clipAt(clip, fromFrame), fromFrame)

  return range(fromFrame + 1, toFrame).flatMap((frame) => {
    const next = options(clipAt(clip, frame), frame)
    // Half a frame early, so rounding never moves a change to the next frame.
    const time = seconds((frame - 0.5) / fps)

    const changed = Object.entries(next).filter(([key, value]) => {
      return value !== last[key]
    })

    last = next

    return changed.map(([key, value]) => {
      return `${time} ${target} ${key} '${value}';`
    })
  })
}

/**
 * A filter whose options follow the points of a clip. Without points it is a plain filter.
 * With points a list of commands sets the exact value of every frame, the same one the preview
 * reads from `clipAt`, so the two can't drift apart.
 */
function liveFilter(live: LiveClip, params: LiveFilterParams): LiveFilter {
  const { clip, fromFrame, out } = live
  const { filter, options, fixed, isTimed = false } = params
  const text = compact([optionText(options(clipAt(clip, fromFrame), fromFrame)), fixed]).join(':')

  if (isEmpty(clip.lines) && !isTimed) {
    return { before: [], step: `${filter}=${text}` }
  }

  const target = `${filter}@live${out.files.length}`
  const lines = commandLines(live, { ...params, target })

  if (isEmpty(lines)) {
    return { before: [], step: `${filter}=${text}` }
  }

  const path = `${out.dir}/live-${out.files.length}.txt`

  addFile(out, { path, text: lines.join('\n') })

  return { before: [`sendcmd=f='${filterPath(path)}'`], step: `${target}=${text}` }
}

/** The filter with its commands, for a chain that has one input. */
export function liveSteps(live: LiveClip, params: LiveFilterParams): string[] {
  const { before, step } = liveFilter(live, params)

  return [...before, step]
}

interface LiveMixParams {
  mode: 'normal' | 'screen'

  /** Three label names that nobody else uses. */
  labels: readonly [string, string, string]

  /** Steps for the copy that is mixed over the picture. */
  copy: string
  amount: (clip: EditorClip) => number
}

/** Mixes a changed copy over the picture. Labels make it one step of the chain. */
export function liveMix(live: LiveClip, params: LiveMixParams): string[] {
  const { labels, copy, mode, amount } = params
  const [plain, raw, done] = labels

  const { before, step } = liveFilter(live, {
    filter: 'blend',
    options: (clip) => {
      return { all_mode: mode, all_opacity: seconds(amount(clip)) }
    },
  })

  // Less opacity shows more of the first input in `screen`, and more of the second in `normal`.
  const inputs = {
    normal: `[${done}][${plain}]`,
    screen: `[${plain}][${done}]`,
  }[mode]

  return [...before, `split[${plain}][${raw}];[${raw}]${copy}[${done}];${inputs}${step}`]
}
