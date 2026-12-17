/**
 * Turns a repo-rooted glob into a regular expression test.
 * `**` matches any path and `*` stays inside one segment.
 */
export function matchesGlob(pattern, file) {
  let regex = '^'

  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern[index]

    if (char === '*' && pattern[index + 1] === '*') {
      if (pattern[index + 2] === '/') {
        regex += '(?:.*/)?'
        index += 2
      } else {
        regex += '.*'
        index += 1
      }

      continue
    }

    if (char === '*') {
      regex += '[^/]*'
      continue
    }

    if ('\\^$.|?+()[]{}'.includes(char)) {
      regex += `\\${char}`
      continue
    }

    regex += char
  }

  regex += '$'

  return new RegExp(regex).test(file)
}

/**
 * Keeps the case files with a glob that matches a changed path or whose own path changed.
 */
export function selectChangedFiles(files, changedPaths) {
  const changed = new Set(changedPaths)

  return files.filter((entry) => {
    if (changed.has(entry.file)) {
      return true
    }

    return entry.globs.some((glob) => {
      return changedPaths.some((path) => matchesGlob(glob, path))
    })
  })
}
