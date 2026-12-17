/**
 * Formats the diagnostics block printed right after a FAIL line.
 * Server stderr already carries the tool engine child output.
 */
export function formatFailureDiagnostics(params) {
  const { name, width, attempt, diagnostics } = params
  const heading = `# diagnostics ${name} ${String(width)} attempt ${String(attempt)}`

  return `${heading}\n${diagnostics.trimEnd()}\n`
}
