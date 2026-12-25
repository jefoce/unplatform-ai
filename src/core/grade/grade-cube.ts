/** Entries per axis of the color table of the Grade engine. */
export const GRADE_TABLE_SIDE = 33

const LAST = GRADE_TABLE_SIDE - 1

/** Color of one entry before the grade. Red runs fastest. */
function plainColor(cell: number): readonly [number, number, number] {
  return [
    (cell % GRADE_TABLE_SIDE) / LAST,
    (Math.floor(cell / GRADE_TABLE_SIDE) % GRADE_TABLE_SIDE) / LAST,
    Math.floor(cell / GRADE_TABLE_SIDE ** 2) / LAST,
  ]
}

/** The engine table with its strength mixed in, clamped to colors a screen has. */
export function bakedTable(table: Float32Array, strength: number): Float32Array<ArrayBuffer> {
  const share = strength / 100
  const baked = new Float32Array(table.length)

  for (let cell = 0; cell < table.length / 3; cell += 1) {
    for (const [channel, plain] of plainColor(cell).entries()) {
      const at = cell * 3 + channel
      const graded = Math.min(1, Math.max(0, table[at] ?? plain))

      baked[at] = plain + (graded - plain) * share
    }
  }

  return baked
}

/** A baked table as a `.cube` file for ffmpeg. */
export function cubeText(baked: Float32Array): string {
  const lines = [`LUT_3D_SIZE ${GRADE_TABLE_SIDE}`]

  for (let at = 0; at < baked.length; at += 3) {
    const color = [baked[at], baked[at + 1], baked[at + 2]].map((value = 0) => {
      return value.toFixed(5)
    })

    lines.push(color.join(' '))
  }

  return `${lines.join('\n')}\n`
}
