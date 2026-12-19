const DOM_ROOTS = new Set([
  'document',
  'element',
  'el',
  'node',
  'form',
  'select',
  'input',
  'textarea',
  'target',
  'body',
  'video',
  'audio',
  'dialog',
  'ref',
  'container',
  'root',
  'parent',
  'section',
  'page',
  'currenttarget',
  'field',
  'fieldset',
  'table',
  'listbox',
  'dropzone',
  'drop',
])

const FILE_OWNERS = new Set([
  'data',
  'target',
  'event',
  'datatransfer',
  'clipboarddata',
  'clipboard',
  'input',
  'drop',
  'dropzone',
  'fileinput',
  'currenttarget',
  'source',
  'form',
  'transfer',
])

const ITEM_OWNERS = new Set([
  'datatransfer',
  'transfer',
  'clipboarddata',
  'clipboard',
  'event',
  'drop',
])

const ALWAYS_SKIP_PROPERTIES = new Set(['buffered', 'classlist'])

const CONTEXT_SKIP_PROPERTIES = new Set([
  'children',
  'elements',
  'options',
  'forms',
  'rules',
  'cssrules',
  'stylesheets',
  'media',
  'plugins',
  'mimes',
  'images',
  'links',
  'scripts',
  'anchors',
  'applets',
  'embeds',
])

const UNIQUE_SKIP_IDENTIFIERS = new Set(['buffered', 'classList', 'arguments', 'constructor'])

const DOM_COLLECTION_GETTERS = new Set([
  'queryselectorall',
  'getelementsbyclassname',
  'getelementsbytagname',
  'getelementsbytagnamens',
  'getelementsbyname',
  'getclientrects',
])

function splitTopLevelUnion(text) {
  const parts = []
  let depth = 0
  let start = 0

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]

    if (char === '<' || char === '(' || char === '[' || char === '{') {
      depth += 1
    } else if (char === '>' || char === ')' || char === ']' || char === '}') {
      depth -= 1
    } else if (char === '|' && depth === 0) {
      parts.push(text.slice(start, index))
      start = index + 1
    }
  }

  parts.push(text.slice(start))

  return parts.map((part) => {
    return part.trim()
  })
}

function resolveAlias(text, aliases, seen) {
  let current = text
  let guard = 0

  while (guard < 5) {
    const key = current.trim()

    if (!aliases || !aliases.has(key) || seen.has(key)) {
      break
    }

    seen.add(key)
    current = aliases.get(key)
    guard += 1
  }

  return current
}

function isPlainSingleType(rawText, aliases, seen) {
  const resolved = resolveAlias(rawText.trim(), aliases, seen)
  const text = resolved.trim().replace(/^readonly\s+/u, '')

  if (text === 'string') {
    return true
  }

  if (text.endsWith('[]')) {
    return true
  }

  return /^(?:Readonly)?Array<[\s\S]+>$/u.test(text)
}

/**
 * True only when the annotated type is a plain array or string.
 */
export function isPlainArrayOrStringType(rawText, aliases) {
  const text = rawText.trim()

  if (text === '') {
    return false
  }

  const seen = new Set()
  const parts = splitTopLevelUnion(text)

  if (parts.length > 1) {
    return parts.every((part) => {
      return isPlainSingleType(part, aliases, seen)
    })
  }

  return isPlainSingleType(text, aliases, seen)
}

/**
 * True for non-array collection shapes where lodash isEmpty or a length check can differ.
 */
export function isSkippedCollectionReceiver(params) {
  const { chainNames, propertyName, calleeName } = params

  if (calleeName && DOM_COLLECTION_GETTERS.has(calleeName.toLowerCase())) {
    return true
  }

  if (!propertyName) {
    return false
  }

  const property = propertyName.toLowerCase()

  if (ALWAYS_SKIP_PROPERTIES.has(property)) {
    return true
  }

  const lowerChain = chainNames.map((name) => {
    return name.toLowerCase()
  })

  if (property === 'files') {
    return lowerChain.some((name) => {
      return FILE_OWNERS.has(name)
    })
  }

  if (property === 'items') {
    return lowerChain.some((name) => {
      return ITEM_OWNERS.has(name)
    })
  }

  if (CONTEXT_SKIP_PROPERTIES.has(property)) {
    return lowerChain.some((name) => {
      return DOM_ROOTS.has(name)
    })
  }

  return false
}

export function isUniqueSkippedIdentifier(name) {
  return UNIQUE_SKIP_IDENTIFIERS.has(name)
}

const SKIPPED_FACTORY_TYPES = new Set([
  'Buffer',
  'Uint8Array',
  'Uint8ClampedArray',
  'Uint16Array',
  'Uint32Array',
  'Int8Array',
  'Int16Array',
  'Int32Array',
  'Float32Array',
  'Float64Array',
  'BigInt64Array',
  'BigUint64Array',
  'ArrayBuffer',
  'SharedArrayBuffer',
  'DataView',
  'Map',
  'Set',
  'WeakMap',
  'WeakSet',
  'FormData',
  'Headers',
  'URLSearchParams',
])

export function isSkippedFactoryChain(chainNames) {
  return chainNames.some((name) => {
    return SKIPPED_FACTORY_TYPES.has(name)
  })
}
