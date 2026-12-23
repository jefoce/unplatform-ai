const MAX_VIOLATIONS = 20

export interface ViolationList {
  items: string[]
  count: number
}

export function createViolationList(): ViolationList {
  return { items: [], count: 0 }
}

export function addViolation(list: ViolationList, text: string): void {
  list.count += 1

  if (list.items.length < MAX_VIOLATIONS) {
    list.items.push(text)
  }
}

export function finishViolations(list: ViolationList): string[] {
  const hidden = list.count - list.items.length

  if (hidden > 0) {
    list.items.push(`... and ${String(hidden)} more`)
  }

  return list.items
}

export function combine<A, B, C>(
  items: readonly A[],
  values: readonly B[],
  merge: (item: A, value: B) => C,
): C[] {
  return items.flatMap((item) => {
    return values.map((value) => {
      return merge(item, value)
    })
  })
}

export function relativeDiff(first: number, second: number): number {
  const scale = Math.max(Math.abs(first), Math.abs(second))

  if (scale === 0) {
    return 0
  }

  return Math.abs(first - second) / scale
}

export function shortNumber(value: number): string {
  return String(Number(value.toPrecision(6)))
}
