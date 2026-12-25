import type { ClipTitle } from './title-schema'

export const TITLE_STYLES = [
  'clean',
  'outline',
  'pop',
  'neon',
  'label',
  'gradient',
  'block',
  'glitch',
  'dream',
  'elegant',
  'comic',
  'terminal',
] as const

export type TitleStyle = (typeof TITLE_STYLES)[number]

export const TITLE_STYLE_LABELS = {
  clean: 'Clean',
  outline: 'Outline',
  pop: 'Pop',
  neon: 'Neon',
  label: 'Label',
  gradient: 'Gradient',
  block: '3D block',
  glitch: 'Glitch',
  dream: 'Dream',
  elegant: 'Elegant',
  comic: 'Comic',
  terminal: 'Terminal',
} satisfies Record<TitleStyle, string>

/** Looks and movement a style may set. Text, captions and lines of the title stay. */
type StyleChange = Partial<
  Omit<ClipTitle, 'text' | 'cues' | 'align' | 'wordStyle' | 'wordColor' | 'inSec' | 'outSec'>
>

const PLAIN: StyleChange = {
  color: '#ffffff',
  endColor: null,
  isBold: true,
  isItalic: false,
  isUpper: false,
  font: 'sans',
  leading: 118,
  spacing: 0,
  outline: 0,
  outlineColor: '#000000',
  shadow: 0,
  shadowColor: '#000000',
  shadowBlur: 24,
  shadowDistance: 8,
  shadowAngle: 90,
  glow: 0,
  plate: 0,
  plateRound: 30,
  blur: 0,
  split: 0,
  moveIn: 'none',
  moveOut: 'none',
  loop: 'none',
}

const CHANGES = {
  clean: { shadow: 55, moveIn: 'fade', moveOut: 'fade' },
  outline: { outline: 60, moveIn: 'pop' },
  pop: {
    font: 'heavy',
    isBold: false,
    isUpper: true,
    color: '#ffe14d',
    outline: 70,
    shadow: 100,
    shadowBlur: 0,
    shadowDistance: 22,
    shadowAngle: 60,
    moveIn: 'pop',
  },
  neon: { color: '#ffffff', glow: 100, glowColor: '#ff3df2', moveIn: 'fade', loop: 'flicker' },
  label: { plate: 100, plateColor: '#ffffff', color: '#111111', plateRound: 35, moveIn: 'rise' },
  gradient: { color: '#ffd36e', endColor: '#ff4fa3', shadow: 40, moveIn: 'words' },
  block: {
    isUpper: true,
    color: '#ffffff',
    shadow: 100,
    shadowColor: '#3b5bff',
    shadowBlur: 0,
    shadowDistance: 30,
    shadowAngle: 45,
    moveIn: 'drop',
  },
  glitch: { font: 'mono', isUpper: true, split: 45, loop: 'glitch' },
  dream: {
    color: '#fff4fb',
    glow: 45,
    glowColor: '#ffffff',
    blur: 6,
    moveIn: 'blur',
    loop: 'float',
  },
  elegant: { font: 'serif', isBold: false, isItalic: true, spacing: 4, shadow: 35, moveIn: 'blur' },
  comic: {
    font: 'hand',
    color: '#ffffff',
    outline: 80,
    outlineColor: '#e6362f',
    moveIn: 'pop',
    loop: 'swing',
  },
  terminal: {
    font: 'mono',
    isBold: false,
    color: '#7dff8a',
    glow: 30,
    glowColor: '#1fff4b',
    moveIn: 'type',
  },
} satisfies Record<TitleStyle, StyleChange>

/** A style replaces every look and movement of a title and keeps its words. */
export function applyTitleStyle(title: ClipTitle, style: TitleStyle): ClipTitle {
  return { ...title, ...PLAIN, ...CHANGES[style] }
}
