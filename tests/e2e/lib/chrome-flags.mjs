/**
 * Static Chrome flags for the headless run.
 * `--disable-lcd-text` keeps white glyphs grayscale, so Linux CI has no
 * subpixel color fringes like the green in the Image field's 1:1 chip.
 */
export const BASE_CHROME_FLAGS = [
  '--headless',
  '--disable-gpu',
  '--disable-extensions',
  '--disable-component-extensions-with-background-pages',
  '--disable-dev-shm-usage',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-lcd-text',
]

/**
 * Flags for a case that draws with WebGL. Software drawing gives the same picture everywhere.
 */
export const WEBGL_CHROME_FLAGS = [
  ...BASE_CHROME_FLAGS.filter((flag) => {
    return flag !== '--disable-gpu'
  }),
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
]

/**
 * How far a pixel's green channel leads red and blue.
 */
export function greenExcess(pixel) {
  const [red, green, blue] = pixel

  return green - Math.max(red, blue)
}
