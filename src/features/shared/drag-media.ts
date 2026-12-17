/**
 * True when a native drag carries local files from the OS.
 */
export function carriesMedia(types: readonly string[]): boolean {
  return types.includes('Files')
}
