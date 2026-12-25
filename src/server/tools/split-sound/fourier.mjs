// @ts-check

const SIZE = 2048
const HOP = 512
const BINS = SIZE / 2 + 1

/** @type {Float64Array} */
const window = Float64Array.from({ length: SIZE }, (_, at) => {
  return 0.5 - 0.5 * Math.cos((2 * Math.PI * at) / SIZE)
})

const cosines = Float64Array.from({ length: SIZE / 2 }, (_, at) => {
  return Math.cos((2 * Math.PI * at) / SIZE)
})

const sines = Float64Array.from({ length: SIZE / 2 }, (_, at) => {
  return Math.sin((2 * Math.PI * at) / SIZE)
})

const reversed = Uint16Array.from({ length: SIZE }, (_, at) => {
  let value = 0

  for (let bit = 1, rest = at; bit < SIZE; bit <<= 1, rest >>= 1) {
    value = (value << 1) | (rest & 1)
  }

  return value
})

/**
 * @param {ArrayLike<number>} list
 * @param {number} place
 */
export function read(list, place) {
  return list[place] ?? 0
}

/**
 * Puts every value on the place the transform starts from.
 * @param {Float64Array} real
 * @param {Float64Array} imaginary
 */
function reorder(real, imaginary) {
  for (let at = 0; at < SIZE; at += 1) {
    const to = read(reversed, at)

    if (to > at) {
      const x = read(real, at)
      const y = read(imaginary, at)

      real[at] = read(real, to)
      real[to] = x
      imaginary[at] = read(imaginary, to)
      imaginary[to] = y
    }
  }
}

/**
 * Fourier transform in place, without scaling.
 * @param {Float64Array} real
 * @param {Float64Array} imaginary
 */
function transform(real, imaginary) {
  reorder(real, imaginary)

  for (let half = 1; half < SIZE; half *= 2) {
    const step = SIZE / (half * 2)

    for (let start = 0; start < SIZE; start += half * 2) {
      for (let place = 0; place < half; place += 1) {
        const even = start + place
        const odd = even + half
        const cos = read(cosines, place * step)
        const sin = read(sines, place * step)
        const x = read(real, odd)
        const y = read(imaginary, odd)
        const turnedX = x * cos + y * sin
        const turnedY = y * cos - x * sin
        const evenX = read(real, even)
        const evenY = read(imaginary, even)

        real[odd] = evenX - turnedX
        imaginary[odd] = evenY - turnedY
        real[even] = evenX + turnedX
        imaginary[even] = evenY + turnedY
      }
    }
  }
}

/**
 * Mirrors a place outside of the sound back into it, like reflect padding.
 * @param {number} at
 * @param {number} length
 */
function mirrored(at, length) {
  if (at < 0) {
    return -at
  }

  if (at >= length) {
    return 2 * (length - 1) - at
  }

  return at
}

/** @param {number} length */
export function frameCount(length) {
  return Math.floor(length / HOP) + 1
}

/**
 * Spectrum of one channel as `[real, imaginary]`, each bins by frames.
 * @param {Float32Array} samples
 * @returns {Float32Array}
 */
export function spectrumOf(samples) {
  const frames = frameCount(samples.length)
  const spectrum = new Float32Array(2 * BINS * frames)
  const real = new Float64Array(SIZE)
  const imaginary = new Float64Array(SIZE)

  for (let frame = 0; frame < frames; frame += 1) {
    const start = frame * HOP - SIZE / 2

    for (let at = 0; at < SIZE; at += 1) {
      real[at] = read(samples, mirrored(start + at, samples.length)) * read(window, at)
    }

    imaginary.fill(0)
    transform(real, imaginary)

    for (let bin = 0; bin < BINS; bin += 1) {
      spectrum[bin * frames + frame] = read(real, bin)
      spectrum[(BINS + bin) * frames + frame] = read(imaginary, bin)
    }
  }

  return spectrum
}

/**
 * Sound of a spectrum. The other way of `spectrumOf`.
 * @param {Float32Array} spectrum
 * @param {number} length
 * @returns {Float32Array}
 */
export function soundOf(spectrum, length) {
  const frames = frameCount(length)
  const sum = new Float64Array(length + SIZE)
  const weight = new Float64Array(length + SIZE)
  const real = new Float64Array(SIZE)
  const imaginary = new Float64Array(SIZE)

  for (let frame = 0; frame < frames; frame += 1) {
    for (let bin = 0; bin < BINS; bin += 1) {
      const x = read(spectrum, bin * frames + frame)
      const y = read(spectrum, (BINS + bin) * frames + frame)

      // Turning the sign of the imaginary part makes the same transform run backwards.
      real[bin] = x
      imaginary[bin] = -y

      if (bin > 0 && bin < SIZE / 2) {
        real[SIZE - bin] = x
        imaginary[SIZE - bin] = y
      }
    }

    transform(real, imaginary)

    for (let at = 0; at < SIZE; at += 1) {
      const to = frame * HOP + at
      const shape = read(window, at)

      sum[to] = read(sum, to) + (read(real, at) / SIZE) * shape
      weight[to] = read(weight, to) + shape * shape
    }
  }

  return Float32Array.from({ length }, (_, at) => {
    return read(sum, at + SIZE / 2) / Math.max(read(weight, at + SIZE / 2), 1e-8)
  })
}
