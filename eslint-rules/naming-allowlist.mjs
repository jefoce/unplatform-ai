export const NAMING_ALLOWLIST = {
  pascalcaseComponent: [
    {
      file: 'src/features/generator/generate/ToolBarOptionChips.tsx',
      reason: 'Legacy helper module exports parameterChipFor, not a same-named component.',
    },
  ],
  useFileHook: [
    {
      file: 'src/features/history/actions/use-card-actions.tsx',
      reason: 'Legacy hook returns a JSX confirm dialog with its state.',
    },
    {
      file: 'src/features/tools/mask/use-mask-areas-save.ts',
      reason: 'Legacy save helper named use-*.ts, exports no hook.',
    },
    {
      file: 'src/features/shared/use-mask-request.ts',
      reason: 'Legacy request store module exports a store and helpers, no hook function.',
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
