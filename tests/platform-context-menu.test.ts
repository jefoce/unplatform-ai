// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest'

import { installContextMenuGuard } from '../src/lib/platform/context-menu'

beforeAll(() => {
  installContextMenuGuard(document)
})

function isMenuCanceled(element: Element): boolean {
  const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })

  element.dispatchEvent(event)

  return event.defaultPrevented
}

describe('desktop context menu', () => {
  it('cancels the web menu on the page', () => {
    expect(isMenuCanceled(document.body)).toBe(true)
  })

  it('keeps the web menu in an input', () => {
    const input = document.createElement('input')

    document.body.append(input)

    expect(isMenuCanceled(input)).toBe(false)
    input.remove()
  })

  it('keeps the web menu in a textarea', () => {
    const textarea = document.createElement('textarea')

    document.body.append(textarea)

    expect(isMenuCanceled(textarea)).toBe(false)
    textarea.remove()
  })

  it('keeps the web menu in a contenteditable field and its children', () => {
    const editor = document.createElement('div')
    const child = document.createElement('span')

    editor.setAttribute('contenteditable', 'true')
    editor.append(child)
    document.body.append(editor)

    expect(isMenuCanceled(editor)).toBe(false)
    expect(isMenuCanceled(child)).toBe(false)
    editor.remove()
  })

  it('cancels the web menu on a non editable contenteditable node', () => {
    const editor = document.createElement('div')

    editor.setAttribute('contenteditable', 'false')
    document.body.append(editor)

    expect(isMenuCanceled(editor)).toBe(true)
    editor.remove()
  })
})
