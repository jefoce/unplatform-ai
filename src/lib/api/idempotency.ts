/**
 * One key per Generate click, so a repeated submit never bills twice.
 */
export function newIdempotencyKey(): string {
  return crypto.randomUUID()
}

/**
 * Request headers carrying one Generate key.
 */
export function idempotencyHeaders(key: string): HeadersInit {
  return { 'Idempotency-Key': key }
}
