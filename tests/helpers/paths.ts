/**
 * Makes a path from a platform walk use forward slashes.
 * Windows `readdir` and `path.relative` return backslashes.
 */
export function toPosixRelative(value: string): string {
  return value.replaceAll('\\', '/')
}
