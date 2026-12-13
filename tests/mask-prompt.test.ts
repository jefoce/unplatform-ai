import { describe, expect, it } from 'vitest'

import {
  areaPosition,
  areaPromptLine,
  type AreaPromptLineParams,
  areaText,
  buildMaskPrompt,
  MASK_AREA_BLEND_TEXT,
  MASK_AREA_PLACEHOLDER,
  type MaskPromptArea,
  type MaskPromptParams,
  type MaskPromptRef,
  normalizeAreaPrompt,
} from '@/core/mask/prompt'

const area: MaskPromptArea = {
  number: 1,
  rect: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 },
  refId: 'ref-1',
}

const refs: MaskPromptRef[] = [{ id: 'ref-1', label: 'Image 2', versionId: null }]

const GUIDE_HEADER =
  'Image 1 is the photo to edit. Image 2 marks each area with a red outline, a red tint and a number. Change only inside the red-outlined area N. Fit the change fully inside its outline. Keep everything outside the areas unchanged.'

const UNION_HEADER = 'Image 1 is the photo to edit. Keep everything outside the areas unchanged.'
const FOOTER = 'Do not draw the red outline, the red tint or the numbers.'

function lineParams(overrides: Partial<AreaPromptLineParams> = {}): AreaPromptLineParams {
  return {
    area,
    transport: 'guide',
    refs,
    labelTemplate: 'image {n}',
    ...overrides,
  }
}

function promptParams(overrides: Partial<MaskPromptParams> = {}): MaskPromptParams {
  return {
    transport: 'guide',
    areas: [area],
    refs,
    labelTemplate: 'image {n}',
    userText: '',
    ...overrides,
  }
}

describe('areaPromptLine', () => {
  it('writes the guide line with position and percent ranges', () => {
    expect(areaPromptLine(lineParams())).toBe(
      'Area 1 (upper left, x 10–30%, y 10–30%): blend in image 3 naturally, match light and perspective.',
    )
  })

  it('drops the area prefix for native-areas', () => {
    expect(areaPromptLine(lineParams({ transport: 'native-areas' }))).toBe(
      'blend in the reference naturally, match light and perspective',
    )
  })

  it('asks for a description when the area has no ref', () => {
    expect(areaPromptLine(lineParams({ refs: [] }))).toBe(
      'Area 1 (upper left, x 10–30%, y 10–30%): <describe the change>',
    )

    expect(areaPromptLine(lineParams({ transport: 'native-areas', refs: [] }))).toBe(
      '<describe the change>',
    )
  })

  it('renders the label through the model template', () => {
    expect(areaPromptLine(lineParams({ labelTemplate: '<{kind}_{n}>' }))).toContain(
      'blend in <image_3> naturally',
    )

    const capitalized = areaPromptLine(lineParams({ labelTemplate: '{Kind} #{i}' }))

    expect(capitalized).toContain('blend in Image #2 naturally')
  })
})

describe('areaPosition', () => {
  it('reads thirds from the bounding-box center', () => {
    expect(areaPosition({ x: 0.05, y: 0.05, w: 0.1, h: 0.1 })).toBe('upper left')
    expect(areaPosition({ x: 0.45, y: 0.45, w: 0.1, h: 0.1 })).toBe('center')
    expect(areaPosition({ x: 0.85, y: 0.85, w: 0.1, h: 0.1 })).toBe('lower right')
    expect(areaPosition({ x: 0.45, y: 0.05, w: 0.1, h: 0.1 })).toBe('upper')
  })

  it('keeps the thirds boundary in the center band', () => {
    expect(areaPosition({ x: 1 / 3, y: 1 / 3, w: 0, h: 0 })).toBe('center')
    expect(areaPosition({ x: 0.3, y: 0.3, w: 0, h: 0 })).toBe('upper left')
  })
})

describe('buildMaskPrompt', () => {
  it('builds the guide prompt exactly', () => {
    expect(buildMaskPrompt(promptParams()).prompt).toBe(
      [
        GUIDE_HEADER,
        'Area 1 (upper left, x 10–30%, y 10–30%): blend in image 3 naturally, match light and perspective.',
        FOOTER,
      ].join('\n'),
    )
  })

  it('drops the guide sentence for native-union and starts refs at image 2', () => {
    expect(buildMaskPrompt(promptParams({ transport: 'native-union' })).prompt).toBe(
      [
        UNION_HEADER,
        'Area 1 (upper left, x 10–30%, y 10–30%): blend in image 2 naturally, match light and perspective.',
        FOOTER,
      ].join('\n'),
    )
  })

  it('returns only the per-area lines for native-areas', () => {
    const result = buildMaskPrompt(promptParams({ transport: 'native-areas' }))

    expect(result.prompt).toBe('blend in the reference naturally, match light and perspective')

    expect(result.areaLines).toEqual([
      'blend in the reference naturally, match light and perspective',
    ])
  })

  it('keeps the user text as the native-areas prompt', () => {
    const result = buildMaskPrompt(
      promptParams({ transport: 'native-areas', userText: 'Make it warmer.' }),
    )

    expect(result.prompt).toBe('Make it warmer.')
  })

  it('rewrites only the area lines', () => {
    const userText = [
      'Make it warmer.',
      '',
      'Area 9 (center, x 0–10%, y 0–10%): old line',
      FOOTER,
    ].join('\n')

    expect(buildMaskPrompt(promptParams({ userText })).prompt).toBe(
      [
        GUIDE_HEADER,
        'Area 1 (upper left, x 10–30%, y 10–30%): blend in image 3 naturally, match light and perspective.',
        'Make it warmer.',
        FOOTER,
      ].join('\n'),
    )
  })

  it('never sends the placeholder to the model', () => {
    const request = buildMaskPrompt(promptParams({ refs: [] }))
    const display = buildMaskPrompt(promptParams({ refs: [], isPlaceholderShown: true }))

    expect(request.prompt).not.toContain('<describe the change>')
    expect(request.areaLines).toEqual([])

    expect(display.prompt).toContain(
      'Area 1 (upper left, x 10–30%, y 10–30%): <describe the change>',
    )
  })

  it('keeps the area text the user typed', () => {
    const result = buildMaskPrompt(
      promptParams({
        refs: [],
        userText: 'Area 1 (upper left, x 10–30%, y 10–30%): add a hat',
      }),
    )

    expect(result.prompt).toContain('Area 1 (upper left, x 10–30%, y 10–30%): add a hat')
  })

  it('rounds ranges to whole percents', () => {
    const rounded = buildMaskPrompt(
      promptParams({ areas: [{ ...area, rect: { x: 0.125, y: 0.124, w: 0.211, h: 0.2 } }] }),
    )

    expect(rounded.prompt).toContain('x 13–34%, y 12–32%')
  })
})

describe('buildMaskPrompt generated lines', () => {
  it('drops a header the editor wrote as a mention', () => {
    const userText = [
      '@Image 1 is the photo to edit. Keep everything outside the areas unchanged.',
      'Area 9 (center, x 0–10%, y 0–10%): old line',
      'Make it warmer.',
    ].join('\n')

    expect(buildMaskPrompt(promptParams({ transport: 'native-union', userText })).prompt).toBe(
      [
        UNION_HEADER,
        'Area 1 (upper left, x 10–30%, y 10–30%): blend in image 2 naturally, match light and perspective.',
        'Make it warmer.',
        FOOTER,
      ].join('\n'),
    )
  })
})

describe('areaText', () => {
  it('shows the reference default for an area with a reference', () => {
    expect(areaText({ prompt: '', refId: 'ref-1' })).toEqual({
      value: MASK_AREA_BLEND_TEXT,
      placeholder: '',
      isCustom: false,
    })
  })

  it('shows the placeholder and an empty value without a reference', () => {
    expect(areaText({ prompt: '', refId: null })).toEqual({
      value: '',
      placeholder: MASK_AREA_PLACEHOLDER,
      isCustom: false,
    })
  })

  it('shows the reference default as the value but not custom text', () => {
    expect(areaText({ prompt: MASK_AREA_BLEND_TEXT, refId: 'ref-1' }).isCustom).toBe(false)
    expect(areaText({ prompt: MASK_AREA_BLEND_TEXT, refId: null }).isCustom).toBe(true)
  })

  it('swaps the default for a non-custom area when its reference changes', () => {
    expect(areaText({ prompt: '', refId: 'ref-1' }).value).toBe(MASK_AREA_BLEND_TEXT)
    expect(areaText({ prompt: '', refId: null }).value).toBe('')
  })

  it('keeps custom text across a reference change', () => {
    expect(areaText({ prompt: 'make it blue', refId: 'ref-1' }).value).toBe('make it blue')
    expect(areaText({ prompt: 'make it blue', refId: null }).value).toBe('make it blue')
  })
})

describe('normalizeAreaPrompt', () => {
  it('turns empty and whitespace into default', () => {
    expect(normalizeAreaPrompt({ prompt: '', refId: 'ref-1' })).toBe('')
    expect(normalizeAreaPrompt({ prompt: '  \n ', refId: 'ref-1' })).toBe('')
  })

  it('turns the reference default into default', () => {
    expect(normalizeAreaPrompt({ prompt: `  ${MASK_AREA_BLEND_TEXT}  `, refId: 'ref-1' })).toBe('')
  })

  it('turns the placeholder into default', () => {
    expect(normalizeAreaPrompt({ prompt: MASK_AREA_PLACEHOLDER, refId: null })).toBe('')
  })

  it('keeps custom text trimmed', () => {
    expect(normalizeAreaPrompt({ prompt: '  make it blue  ', refId: null })).toBe('make it blue')
  })
})
