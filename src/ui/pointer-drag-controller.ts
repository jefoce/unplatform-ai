'use client'

import { isFunction, isNil } from 'lodash-es'

export interface DragPoint {
  x: number
  y: number
}

interface DragSize {
  width: number
  height: number
}

export interface PointerDragSource {
  payload: unknown
  ghostSrc?: string
  ghostSize?: DragSize
  ghostAttrs?: Record<string, string>
  onStart?: () => void
  onEnd?: () => void
  onCancel?: () => void
}

export interface PointerDropTarget {
  el: Element
  accepts: (payload: unknown) => boolean
  onDrop?: (payload: unknown, point: DragPoint) => void
  onHover?: (payload: unknown, point: DragPoint) => void
  onLeave?: () => void
}

export interface BeginDragParams {
  pointerId: number
  startX: number
  startY: number
  source: PointerDragSource
  el: Element
}

interface PendingDrag {
  pointerId: number
  startX: number
  startY: number
  source: PointerDragSource
  el: Element
  isActive: boolean
}

interface HoverParams {
  payload: unknown
  point: DragPoint
}

const ACTIVATION_DISTANCE = 4
const GHOST_Z_INDEX = '2147483000'

const targets = new Set<PointerDropTarget>()
const listeners = new Set<() => void>()
let pending: PendingDrag | null = null
let hovered: PointerDropTarget | null = null
let ghost: HTMLDivElement | null = null
let isDragging = false
let isClickSuppressed = false

export function getIsDragging(): boolean {
  return isDragging
}

/**
 * Reports an active or pending pointer drag on the window.
 */
export function hasPendingPointerDrag(): boolean {
  return !isNil(pending)
}

export function getServerIsDragging(): boolean {
  return false
}

export function subscribeDragging(listener: () => void): () => void {
  listeners.add(listener)

  return () => {
    listeners.delete(listener)
  }
}

function setIsDragging(isNext: boolean): void {
  if (isDragging === isNext) {
    return
  }

  isDragging = isNext

  for (const listener of listeners) {
    listener()
  }
}

export function registerDropTarget(target: PointerDropTarget): () => void {
  targets.add(target)

  return () => {
    targets.delete(target)
  }
}

function findTarget(payload: unknown, point: DragPoint): PointerDropTarget | null {
  if (typeof document === 'undefined' || !isFunction(document.elementFromPoint)) {
    return null
  }

  const hit = document.elementFromPoint(point.x, point.y)

  if (isNil(hit)) {
    return null
  }

  let node: Element | null = hit

  while (!isNil(node)) {
    for (const target of targets) {
      if (target.el === node && target.accepts(payload)) {
        return target
      }
    }

    node = node.parentElement
  }

  return null
}

function updateHover(params: HoverParams): void {
  const { payload, point } = params
  const next = findTarget(payload, point)

  if (next !== hovered) {
    hovered?.onLeave?.()
    hovered = next
  }

  next?.onHover?.(payload, point)
}

function createGhost(source: PointerDragSource, el: Element): HTMLDivElement {
  const rect = el.getBoundingClientRect()
  const size = source.ghostSize ?? { width: rect.width, height: rect.height }
  const node = document.createElement('div')

  node.dataset.pointerDragGhost = ''
  node.style.position = 'fixed'
  node.style.left = '0'
  node.style.top = '0'
  node.style.width = `${size.width}px`
  node.style.height = `${size.height}px`
  node.style.pointerEvents = 'none'
  node.style.zIndex = GHOST_Z_INDEX
  node.style.borderRadius = '12px'
  node.style.backgroundSize = 'cover'
  node.style.backgroundPosition = 'center'
  node.style.overflow = 'hidden'
  node.style.opacity = '0.92'
  node.style.boxShadow = 'var(--shadow-drag)'
  node.style.transform = 'translate(-50%, -50%)'

  if (!isNil(source.ghostSrc)) {
    node.style.backgroundImage = `url("${source.ghostSrc}")`
  }

  if (!isNil(source.ghostAttrs)) {
    for (const [key, value] of Object.entries(source.ghostAttrs)) {
      node.setAttribute(key, value)
    }
  }

  document.body.appendChild(node)

  return node
}

function moveGhost(x: number, y: number): void {
  if (isNil(ghost)) {
    return
  }

  ghost.style.left = `${x}px`
  ghost.style.top = `${y}px`
}

function removeGhost(): void {
  ghost?.remove()
  ghost = null
}

function consumeClick(event: MouseEvent): void {
  if (!isClickSuppressed) {
    return
  }

  isClickSuppressed = false
  event.stopPropagation()
  event.preventDefault()
}

function activate(current: PendingDrag): void {
  current.isActive = true
  isClickSuppressed = true
  ghost = createGhost(current.source, current.el)
  setIsDragging(true)
  current.source.onStart?.()
}

function handlePointerMove(event: PointerEvent): void {
  if (isNil(pending) || event.pointerId !== pending.pointerId) {
    return
  }

  if (!pending.isActive) {
    const dx = event.clientX - pending.startX
    const dy = event.clientY - pending.startY

    if (Math.hypot(dx, dy) < ACTIVATION_DISTANCE) {
      return
    }

    activate(pending)
  }

  moveGhost(event.clientX, event.clientY)

  updateHover({
    payload: pending.source.payload,
    point: { x: event.clientX, y: event.clientY },
  })
}

function endDrag(): void {
  window.removeEventListener('pointermove', handlePointerMove)
  window.removeEventListener('pointerup', handlePointerUp)
  window.removeEventListener('pointercancel', handlePointerCancel)
  window.removeEventListener('keydown', handleKeyDown, true)
  removeGhost()
  hovered?.onLeave?.()
  hovered = null
  pending = null
  setIsDragging(false)
}

function handlePointerUp(event: PointerEvent): void {
  if (isNil(pending) || event.pointerId !== pending.pointerId) {
    return
  }

  const current = pending
  const point = { x: event.clientX, y: event.clientY }
  let target: PointerDropTarget | null = null

  if (current.isActive) {
    target = findTarget(current.source.payload, point)
  }

  endDrag()
  current.source.onEnd?.()

  if (!isNil(target)) {
    target.onDrop?.(current.source.payload, point)
  }
}

function handlePointerCancel(event: PointerEvent): void {
  if (isNil(pending) || event.pointerId !== pending.pointerId) {
    return
  }

  const current = pending

  endDrag()
  isClickSuppressed = false

  if (current.isActive) {
    current.source.onCancel?.()
  }
}

function handleKeyDown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || isNil(pending)) {
    return
  }

  const current = pending

  event.preventDefault()
  event.stopPropagation()
  endDrag()
  isClickSuppressed = false

  if (current.isActive) {
    current.source.onCancel?.()
  }
}

export function beginDrag(params: BeginDragParams): void {
  if (!isNil(pending)) {
    return
  }

  pending = { ...params, isActive: false }
  isClickSuppressed = false
  window.addEventListener('pointermove', handlePointerMove)
  window.addEventListener('pointerup', handlePointerUp)
  window.addEventListener('pointercancel', handlePointerCancel)
  window.addEventListener('keydown', handleKeyDown, true)
  window.addEventListener('click', consumeClick, true)
}
