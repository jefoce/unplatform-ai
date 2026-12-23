export const NAMING_ALLOWLIST = {
  pascalcaseComponent: [],
  useFileHook: [],
}

function normalizedFilename(filename) {
  return filename.replaceAll('\\', '/')
}

export function isNamingAllowed(rule, filename) {
  const pathName = normalizedFilename(filename)
  const entries = Object.hasOwn(NAMING_ALLOWLIST, rule) ? NAMING_ALLOWLIST[rule] : []

  return entries.some((entry) => {
    return pathName === entry.file || pathName.endsWith(`/${entry.file}`)
  })
}
