/**
 * Card action buttons follow the card: the tile sets --card-action-size from its
 * width, and a card without it (list rows) keeps the small 24 px size.
 */
export const ROUND_BUTTON_CLASSES =
  'inline-flex size-[var(--card-action-size,1.5rem)] items-center justify-center rounded-full glass-control [--glass-control-tint:var(--glass-tint)] text-fg transition-colors hover:[--glass-control-tint:var(--color-hover-strong)]'

export const HOVER_REVEAL_CLASSES =
  'pointer-events-none opacity-0 transition-opacity group-hover/card:pointer-events-auto group-hover/card:opacity-100 group-has-[:focus-visible]/card:pointer-events-auto group-has-[:focus-visible]/card:opacity-100 group-has-[[data-card-menu][data-state=open]]/card:pointer-events-auto group-has-[[data-card-menu][data-state=open]]/card:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100'

export const ACTIVE_BUTTON_CLASSES =
  'bg-linear-[180deg] from-favorite/[0.22] to-favorite/[0.08] text-favorite linux:bg-page/60'

/**
 * Icon inside a card action button, scaled with the button: 14 px at 24 px, 17 px at 36 px.
 */
export const CARD_ACTION_ICON_CLASSES =
  'size-[calc(var(--card-action-size,1.5rem)*0.25_+_8px)] shrink-0'
