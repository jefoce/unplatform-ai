/** Runs an ffmpeg expression with its own names for the functions. */
export function evaluate(text: string, time: number): number {
  const script = text.replaceAll('if(', 'pick(')
  const stored: number[] = []

  const run = new Function('t', 'pick', 'lt', 'clip', 'st', 'ld', `return ${script}`) as (
    ...args: unknown[]
  ) => number

  return run(
    time,
    (isTrue: boolean, yes: number, no: number) => {
      return isTrue ? yes : no
    },
    (a: number, b: number) => {
      return a < b
    },
    (value: number, low: number, high: number) => {
      return Math.min(Math.max(value, low), high)
    },
    (place: number, value: number) => {
      stored[place] = value

      return value
    },
    (place: number) => {
      return stored[place]
    },
  )
}
