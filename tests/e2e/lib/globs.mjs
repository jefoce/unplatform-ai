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
 * Keeps the case files with a glob that matches at least one changed path.
 */
export function selectChangedFiles(files, changedPaths) {
  return files.filter((entry) => {
    return entry.globs.some((glob) => {
      return changedPaths.some((changed) => matchesGlob(glob, changed))
    })
  })
}
