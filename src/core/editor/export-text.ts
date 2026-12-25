import { isNil } from 'lodash-es'

/** Read this much before the cut and trim in the graph. An input seek alone can be a frame off. */
export const SEEK_LEAD_SEC = 1

export function seconds(value: number): string {
  return String(Number(value.toFixed(6)))
}

export function even(value: number): number {
  return Math.max(2, Math.round(value / 2) * 2)
}

/** A file path inside a filter option. Windows drives need the colon escaped twice. */
export function filterPath(file: string): string {
  return file
    .replaceAll('\\', '/')
    .replaceAll("'", String.raw`'\\\''`)
    .replaceAll(':', String.raw`\:`)
}

/** Every filter a graph uses, so the server can refuse a build without them. */
export function filterNames(graph: readonly string[]): string[] {
  const names = new Set<string>()

  for (const chain of graph) {
    const plain = chain.replaceAll(/'[^']*'/g, '').replaceAll(/\[[^\]]*\]/g, ',')

    for (const step of plain.split(/[,;]/)) {
      const name = /^([a-z]\w*)(?:@\w+)?(?:=|$)/.exec(step)?.[1]

      if (!isNil(name)) {
        names.add(name)
      }
    }
  }

  return [...names].sort((a, b) => {
    return a.localeCompare(b)
  })
}

/** Frame times are whole numbers. ffmpeg cuts the rest off, which would show some clips a frame early. */
export function wholeTime(expression: string): string {
  return `round(${expression})`
}
