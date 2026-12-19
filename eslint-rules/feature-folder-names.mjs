const FORBIDDEN_FOLDERS = new Set(['components', 'hooks', 'utils', 'helpers', 'types'])
const FEATURES_MARKER = 'src/features/'

function featureFolders(filename) {
  const normalized = filename.replaceAll('\\', '/')
  const index = normalized.lastIndexOf(FEATURES_MARKER)

  if (index === -1) {
    return []
  }

  if (index > 0 && normalized[index - 1] !== '/') {
    return []
  }

  const rest = normalized.slice(index + FEATURES_MARKER.length)
  const segments = rest.split('/')

  return segments.slice(0, -1)
}

const featureFolderNames = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      folder: 'Do not use a {{folder}} folder under src/features.',
    },
  },
  create(context) {
    const folder = featureFolders(context.filename).find((segment) => {
      return FORBIDDEN_FOLDERS.has(segment)
    })

    if (!folder) {
      return {}
    }

    return {
      Program(node) {
        context.report({ node, messageId: 'folder', data: { folder } })
      },
    }
  },
}

export default featureFolderNames
