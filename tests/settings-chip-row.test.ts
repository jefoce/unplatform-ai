import { describe, expect, it } from 'vitest'

import { SETTINGS_CHIPS_CLASSES } from '@/features/generator/panel/SettingsRow'

describe('settings chip row rule', () => {
  it('keeps three chips on one row and splits four or more', () => {
    expect(SETTINGS_CHIPS_CLASSES).not.toContain('nth-child(3)')
    expect(SETTINGS_CHIPS_CLASSES).toContain('nth-child(4)')
    expect(SETTINGS_CHIPS_CLASSES).toContain('grid-cols-2')
    expect(SETTINGS_CHIPS_CLASSES).toContain('nth-child(5)')
    expect(SETTINGS_CHIPS_CLASSES).toContain('grid-cols-3')
  })
})
