// @vitest-environment jsdom
import { isNil } from 'lodash-es'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { measuredWidth } from '@/features/generator/model/ModelPickerContent'

interface FakeRow {
  title: string
  price: string
  naturalWidth: number
  priceWidth: number
}

function rect(left: number, width: number): DOMRect {
  return {
    x: left,
    y: 0,
    left,
    top: 0,
    right: left + width,
    bottom: 40,
    width,
    height: 40,
    toJSON: () => {
      return {}
    },
  }
}

function buildMenu(rows: FakeRow[]): HTMLElement {
  const content = document.createElement('div')

  content.setAttribute('data-model-menu', '')

  const reserve = document.createElement('span')

  reserve.setAttribute('data-price-reserve', '')
  Object.defineProperty(reserve, 'offsetWidth', { value: 79 })
  content.appendChild(reserve)

  const naturalWidths = new Map<Element, number>()

  for (const row of rows) {
    const button = document.createElement('button')
    const title = document.createElement('span')

    title.setAttribute('data-model-title', '')
    title.textContent = row.title
    const price = document.createElement('span')

    price.setAttribute('data-price-slot', '')
    price.textContent = row.price
    Object.defineProperty(price, 'offsetWidth', { value: row.priceWidth })
    button.append(title, price)
    content.appendChild(button)
    naturalWidths.set(title, row.naturalWidth)
  }

  const leftEdge = 68
  const rightEdge = 50

  const contentWidth = () => {
    const parsed = Number.parseFloat(content.style.width)

    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed
    }

    return 384
  }

  const titleWidth = (row: FakeRow) => {
    return Math.max(0, contentWidth() - leftEdge - (rightEdge + row.priceWidth))
  }

  Object.defineProperty(content, 'clientWidth', { get: contentWidth })

  content.getBoundingClientRect = () => {
    return rect(0, contentWidth())
  }

  for (const row of rows) {
    const title = [...content.querySelectorAll<HTMLElement>('[data-model-title]')].find((node) => {
      return node.textContent === row.title
    })

    if (isNil(title)) {
      continue
    }

    Object.defineProperty(title, 'clientWidth', {
      get: () => {
        return titleWidth(row)
      },
    })

    Object.defineProperty(title, 'scrollWidth', {
      get: () => {
        return Math.max(titleWidth(row), row.naturalWidth)
      },
    })

    title.getBoundingClientRect = () => {
      return rect(leftEdge, titleWidth(row))
    }
  }

  vi.spyOn(document, 'createRange').mockImplementation(() => {
    let selected: Node | null = null

    return {
      selectNodeContents: (node: Node) => {
        selected = node
      },
      getBoundingClientRect: () => {
        const width = selected instanceof Element ? (naturalWidths.get(selected) ?? 0) : 0

        return rect(0, width)
      },
    } as unknown as Range
  })

  return content
}

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('model picker menu width', () => {
  it('keeps the same width when the same content is measured again after applying it', () => {
    const content = buildMenu([
      { title: 'Long built-in title', price: '$0.10+', naturalWidth: 300, priceWidth: 50 },
      { title: 'Local ComfyUI row', price: '', naturalWidth: 200, priceWidth: 0 },
    ])

    document.body.appendChild(content)

    const first = measuredWidth(content)

    content.style.width = `${String(first)}px`
    const second = measuredWidth(content)

    expect(second).toBe(first)

    const longTitle = [...content.querySelectorAll<HTMLElement>('[data-model-title]')].find(
      (node) => {
        return node.textContent === 'Long built-in title'
      },
    )

    expect(isNil(longTitle)).toBe(false)

    if (!isNil(longTitle)) {
      expect(longTitle.clientWidth).toBeGreaterThanOrEqual(300)
    }
  })
})
