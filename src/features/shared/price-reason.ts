export const PRICE_LOADING_REASON = 'Getting price'
export const PRICE_UNAVAILABLE_REASON = 'Price unavailable'

/**
 * True for the price reasons hidden while a quote is still pending.
 */
export function isPriceReason(reason: string | null | undefined): boolean {
  return reason === PRICE_LOADING_REASON || reason === PRICE_UNAVAILABLE_REASON
}
