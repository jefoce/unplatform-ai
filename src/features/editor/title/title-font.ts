import type { TitleFont } from '@/core/editor/title-schema'
import type { TitleLook } from '@/core/editor/title-state'

/** Fonts that come with macOS, Windows and Linux. The first one a computer has is used. */
const FAMILIES = {
  sans: '',
  round: "ui-rounded, 'SF Pro Rounded', 'Arial Rounded MT Bold', 'Varela Round', Nunito",
  heavy: "Impact, Haettenschweiler, 'Arial Black', 'Archivo Black', Oswald",
  narrow: "'Avenir Next Condensed', 'Arial Narrow', 'Roboto Condensed', 'Liberation Sans Narrow'",
  serif: "'New York', Georgia, 'Times New Roman', 'Noto Serif'",
  hand: "'Bradley Hand', 'Segoe Print', 'Comic Sans MS', 'Comic Neue', cursive",
  mono: "ui-monospace, Menlo, Consolas, 'DejaVu Sans Mono', monospace",
} satisfies Record<TitleFont, string>

export const FONT_LABELS = {
  sans: 'Clean',
  round: 'Round',
  heavy: 'Heavy',
  narrow: 'Narrow',
  serif: 'Serif',
  hand: 'Hand',
  mono: 'Mono',
} satisfies Record<TitleFont, string>

type FontLook = Pick<TitleLook, 'font' | 'isBold' | 'isItalic'>

let appFamily = ''

/** The font of the app. Reading it from the page costs a layout, so it happens once. */
function familyOfApp(): string {
  if (appFamily === '') {
    appFamily = getComputedStyle(document.body).fontFamily
  }

  return appFamily
}

function titleFamily(font: TitleFont): string {
  if (font === 'sans') {
    return familyOfApp()
  }

  return `${FAMILIES[font]}, ${familyOfApp()}`
}

export function canvasFont(look: FontLook, size: number): string {
  const weight = look.isBold ? 700 : 400
  const style = look.isItalic ? 'italic' : 'normal'

  return `${style} ${weight} ${size}px ${titleFamily(look.font)}`
}
