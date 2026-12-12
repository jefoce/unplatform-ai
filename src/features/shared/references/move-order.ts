import { isNil } from 'lodash-es'

interface MoveOrderParams {
  orderNow: string[]
  activeId: string
  overId: string | undefined
}

/**
 * Order after moving active onto over, unchanged when the move does not apply.
 */
export function moveOrder(params: MoveOrderParams): string[] {
  const { orderNow, activeId, overId } = params

  if (isNil(overId)) {
    return orderNow
  }

  const from = orderNow.indexOf(activeId)
  const to = orderNow.indexOf(overId)
  const moved = orderNow[from]

  if (isNil(moved) || from < 0 || to < 0 || from === to) {
    return orderNow
  }

  const next = [...orderNow]

  next.splice(from, 1)
  next.splice(to, 0, moved)

  return next
}
