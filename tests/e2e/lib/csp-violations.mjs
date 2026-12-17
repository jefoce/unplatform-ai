/**
 * True when the collector drops a violation.
 * Only the dev driver eval block is safe to drop, a production eval is app code.
 */
export function isIgnoredCspViolation(blockedURI, isProduction) {
  return !isProduction && blockedURI === 'eval'
}

/**
 * Violation record kept for the case assertions, or null when dropped.
 * Kept free of outer references so the page helper can inline it.
 */
export function collectCspViolation(event, isProduction) {
  if (isIgnoredCspViolation(event.blockedURI, isProduction)) {
    return null
  }

  return {
    directive: event.violatedDirective,
    blockedURI: event.blockedURI,
    sourceFile: event.sourceFile,
    lineNumber: event.lineNumber,
  }
}
