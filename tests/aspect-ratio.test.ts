import { describe, expect, it } from 'vitest'

import { aspectLabel } from '../src/features/shared/aspect-label'

describe('aspectLabel', () => {
  it('reduces a pixel ratio to lowest terms', () => {
    expect(aspectLabel('1280:1280')).toBe('1:1')
    expect(aspectLabel('5504:3072')).toBe('43:24')
    expect(aspectLabel('1920:1080')).toBe('16:9')
  })

  it('keeps an already reduced ratio', () => {
    expect(aspectLabel('16:9')).toBe('16:9')
    expect(aspectLabel('43:24')).toBe('43:24')
  })

  it('keeps canonical labels like 21:9 and 9:21', () => {
    expect(aspectLabel('21:9')).toBe('21:9')
    expect(aspectLabel('9:21')).toBe('9:21')
  })

  it('keeps decimal ratio labels raw', () => {
    expect(aspectLabel('2.35:1')).toBe('2.35:1')
    expect(aspectLabel('9:19.5')).toBe('9:19.5')
    expect(aspectLabel('19.5:9')).toBe('19.5:9')
  })

  it('reads auto as a word', () => {
    expect(aspectLabel('auto')).toBe('Auto')
  })

  it('keeps a malformed value unchanged', () => {
    expect(aspectLabel('custom')).toBe('custom')
    expect(aspectLabel('0:0')).toBe('0:0')
  })
})
