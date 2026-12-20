export const NAMING_ALLOWLIST = {
  pascalcaseComponent: [],
  useFileHook: [
    {
      file: 'src/features/history/actions/use-card-actions.tsx',
      reason: 'Legacy hook returns a JSX confirm dialog with its state.',
    },
  ],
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
