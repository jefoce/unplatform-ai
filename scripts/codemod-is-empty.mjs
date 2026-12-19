#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import ts from 'typescript'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.mjs'])
const IMPORT_MODULE = 'lodash-es'
const IS_EMPTY = 'isEmpty'
const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true })

function scriptKindOf(fileName) {
  if (fileName.endsWith('.tsx')) {
    return ts.ScriptKind.TSX
  }

  if (fileName.endsWith('.mjs')) {
    return ts.ScriptKind.JS
  }

  return ts.ScriptKind.TS
}

function unwrapParens(node) {
  let current = node

  while (ts.isParenthesizedExpression(current)) {
    current = current.expression
  }

  return current
}

function moduleNameOf(declaration) {
  const specifier = declaration.moduleSpecifier

  return ts.isStringLiteral(specifier) ? specifier.text : ''
}

function hasOptionalChain(member) {
  let current = member

  while (
    ts.isPropertyAccessExpression(current) ||
    ts.isElementAccessExpression(current) ||
    ts.isCallExpression(current)
  ) {
    if (current.questionDotToken) {
      return true
    }

    current = current.expression
  }

  return false
}

function isLengthMember(node) {
  return (
    ts.isPropertyAccessExpression(node) && node.name.text === 'length' && !hasOptionalChain(node)
  )
}

function operatorOf(kind) {
  if (kind === ts.SyntaxKind.EqualsEqualsEqualsToken) {
    return '==='
  }

  if (kind === ts.SyntaxKind.ExclamationEqualsEqualsToken) {
    return '!=='
  }

  if (kind === ts.SyntaxKind.GreaterThanToken) {
    return '>'
  }

  return null
}

function receiverText(member, sourceFile) {
  const receiver = unwrapParens(member.expression)
  const text = receiver.getText(sourceFile)
  const isSequence =
    ts.isBinaryExpression(receiver) && receiver.operatorToken.kind === ts.SyntaxKind.CommaToken

  // A top-level sequence needs parentheses inside the call argument list.
  return isSequence ? `(${text})` : text
}

function collectReplacements(sourceFile) {
  const replacements = []

  function visit(node) {
    if (ts.isBinaryExpression(node)) {
      const operator = operatorOf(node.operatorToken.kind)
      const right = unwrapParens(node.right)

      if (
        operator !== null &&
        isLengthMember(unwrapParens(node.left)) &&
        ts.isNumericLiteral(right) &&
        right.getText(sourceFile) === '0'
      ) {
        const receiver = receiverText(unwrapParens(node.left), sourceFile)
        const call = `${IS_EMPTY}(${receiver})`

        replacements.push({
          start: node.getStart(sourceFile),
          end: node.getEnd(),
          text: operator === '===' ? call : `!${call}`,
        })

        return
      }
    }

    ts.forEachChild(node, visit)
  }

  visit(sourceFile)

  return replacements
}

function compareText(a, b) {
  return collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0)
}

function sourceSortKey(source) {
  return source
    .replace(/^[./]*\.$/, '$&/')
    .replace(/^[./]*\/$/, '$&,')
    .replace(/[./_-]/g, (char) => {
      if (char === '.') {
        return '_'
      }

      if (char === '/') {
        return '-'
      }

      if (char === '_') {
        return '.'
      }

      return '/'
    })
}

function importSortPosition(declaration) {
  const source = moduleNameOf(declaration)
  const clause = declaration.importClause
  const isSideEffect = clause === undefined
  const isTypeOnly = clause !== undefined && clause.isTypeOnly
  const matchSource = isSideEffect ? `\0${source}` : isTypeOnly ? `${source}\0` : source
  const key = sourceSortKey(source)

  if (isSideEffect) {
    return { group: 0, bucket: 0, key }
  }

  if (matchSource.startsWith('node:')) {
    return { group: 1, bucket: 0, key }
  }

  if (matchSource === 'react') {
    return { group: 2, bucket: 0, key }
  }

  if (matchSource.startsWith('react-dom')) {
    return { group: 2, bucket: 1, key }
  }

  if (matchSource.startsWith('next')) {
    return { group: 2, bucket: 2, key }
  }

  if (/^@?\w/u.test(matchSource)) {
    return { group: 2, bucket: 3, key }
  }

  if (matchSource.startsWith('@/')) {
    return { group: 3, bucket: 0, key }
  }

  if (matchSource.startsWith('..')) {
    return { group: 4, bucket: 0, key }
  }

  if (matchSource.startsWith('.')) {
    return { group: 4, bucket: 1, key }
  }

  return { group: 5, bucket: 0, key }
}

function compareImportPositions(a, b) {
  if (a.group !== b.group) {
    return a.group - b.group
  }

  if (a.bucket !== b.bucket) {
    return a.bucket - b.bucket
  }

  return compareText(a.key, b.key)
}

function bindingHasIsEmpty(name) {
  if (ts.isIdentifier(name)) {
    return name.text === IS_EMPTY
  }

  if (ts.isObjectBindingPattern(name) || ts.isArrayBindingPattern(name)) {
    return name.elements.some((element) => {
      return ts.isBindingElement(element) && bindingHasIsEmpty(element.name)
    })
  }

  return false
}

function hasIsEmptyBinding(sourceFile) {
  let found = false

  function visit(node) {
    if (found) {
      return
    }

    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause
      const bindings = clause?.namedBindings

      if (clause?.name?.text === IS_EMPTY) {
        found = true
      } else if (bindings && ts.isNamespaceImport(bindings) && bindings.name.text === IS_EMPTY) {
        found = true
      } else if (
        bindings &&
        ts.isNamedImports(bindings) &&
        bindings.elements.some((specifier) => {
          return specifier.name.text === IS_EMPTY
        })
      ) {
        found = true
      }

      return
    }

    if (ts.isVariableDeclaration(node) || ts.isParameter(node)) {
      if (bindingHasIsEmpty(node.name)) {
        found = true

        return
      }
    } else if (
      (ts.isFunctionDeclaration(node) ||
        ts.isFunctionExpression(node) ||
        ts.isClassDeclaration(node) ||
        ts.isClassExpression(node)) &&
      node.name?.text === IS_EMPTY
    ) {
      found = true

      return
    } else if (
      (ts.isInterfaceDeclaration(node) ||
        ts.isTypeAliasDeclaration(node) ||
        ts.isEnumDeclaration(node)) &&
      node.name.text === IS_EMPTY
    ) {
      found = true

      return
    }

    ts.forEachChild(node, visit)
  }

  visit(sourceFile)

  return found
}

function emptyFileInsertEdit(source, sourceFile) {
  let offset = 0

  if (source.startsWith('#!')) {
    const newline = source.indexOf('\n')
    offset = newline === -1 ? source.length : newline + 1
  }

  const check = source.slice(offset).match(/^\/\/[ \t]*@ts-check[^\n]*(?:\r?\n|$)/)
  if (check) {
    offset += check[0].length
  }

  let isAfterDirective = false

  for (const statement of sourceFile.statements) {
    if (ts.isExpressionStatement(statement) && ts.isStringLiteral(statement.expression)) {
      offset = Math.max(offset, statement.getEnd())
      isAfterDirective = true
      continue
    }

    break
  }

  while (source[offset] === '\n' || source[offset] === '\r') {
    offset += 1
  }

  const head = source.slice(0, offset)
  let prefix = ''

  if (head.length > 0 && !head.endsWith('\n')) {
    prefix = isAfterDirective ? '\n\n' : '\n'
  }

  return {
    start: offset,
    end: offset,
    text: `${prefix}import { ${IS_EMPTY} } from '${IMPORT_MODULE}'\n\n`,
  }
}

function planNewImport(imports, sourceFile) {
  const newPosition = { group: 2, bucket: 3, key: sourceSortKey(IMPORT_MODULE) }
  const importText = `import { ${IS_EMPTY} } from '${IMPORT_MODULE}'`
  const nextIndex = imports.findIndex((declaration) => {
    return compareImportPositions(importSortPosition(declaration), newPosition) > 0
  })

  if (nextIndex === -1) {
    const last = imports[imports.length - 1]
    const position = last.getEnd()
    const separator = importSortPosition(last).group < 2 ? '\n\n' : '\n'

    return { start: position, end: position, text: `${separator}${importText}` }
  }

  const next = imports[nextIndex]
  const nextPosition = importSortPosition(next)

  if (nextPosition.group === 2) {
    const start = next.getStart(sourceFile)

    return { start, end: start, text: `${importText}\n` }
  }

  if (nextIndex > 0) {
    const previous = imports[nextIndex - 1]
    const position = previous.getEnd()
    const separator = importSortPosition(previous).group < 2 ? '\n\n' : '\n'

    return { start: position, end: position, text: `${separator}${importText}` }
  }

  const start = next.getStart(sourceFile)

  return { start, end: start, text: `${importText}\n\n` }
}

function buildImportEdit(source, sourceFile, fileName) {
  const imports = sourceFile.statements.filter((statement) => {
    return ts.isImportDeclaration(statement)
  })
  const lodashImports = imports.filter((declaration) => {
    return moduleNameOf(declaration) === IMPORT_MODULE
  })

  for (const declaration of lodashImports) {
    const bindings = declaration.importClause?.namedBindings

    if (bindings && ts.isNamedImports(bindings)) {
      const hasEmpty = bindings.elements.some((specifier) => {
        return specifier.name.text === IS_EMPTY
      })

      if (hasEmpty) {
        return null
      }
    }
  }

  if (hasIsEmptyBinding(sourceFile)) {
    throw new Error(`${fileName}: isEmpty is already a local binding, rename it first`)
  }

  const extendable = lodashImports.find((declaration) => {
    const clause = declaration.importClause

    return (
      clause !== undefined &&
      !clause.isTypeOnly &&
      clause.namedBindings !== undefined &&
      ts.isNamedImports(clause.namedBindings)
    )
  })

  if (extendable) {
    const clause = extendable.importClause
    const bindings = clause.namedBindings
    const entries = bindings.elements.map((specifier) => {
      const imported = (specifier.propertyName ?? specifier.name).text
      const local = specifier.name.text
      const text = specifier.propertyName ? `${imported} as ${local}` : local

      return { imported, local, text }
    })

    entries.push({ imported: IS_EMPTY, local: IS_EMPTY, text: IS_EMPTY })
    entries.sort((a, b) => {
      return compareText(a.imported, b.imported) || compareText(a.local, b.local)
    })

    const defaultImport = clause.name ? `${clause.name.getText(sourceFile)}, ` : ''

    return {
      start: extendable.getStart(sourceFile),
      end: extendable.getEnd(),
      text: `import ${defaultImport}{ ${entries
        .map((entry) => {
          return entry.text
        })
        .join(', ')} } from '${IMPORT_MODULE}'`,
    }
  }

  if (imports.length > 0) {
    return planNewImport(imports, sourceFile)
  }

  return emptyFileInsertEdit(source, sourceFile)
}

/**
 * Rewrites zero length comparisons to isEmpty or !isEmpty and adds the import.
 * Returns the new source and the number of comparisons rewritten.
 */
export function transformIsEmpty(source, fileName) {
  if (!source.includes('length')) {
    return { code: source, count: 0 }
  }

  const sourceFile = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    scriptKindOf(fileName),
  )
  const replacements = collectReplacements(sourceFile)

  if (replacements.length === 0) {
    return { code: source, count: 0 }
  }

  const importEdit = buildImportEdit(source, sourceFile, fileName)
  const edits = importEdit ? [...replacements, importEdit] : replacements

  edits.sort((a, b) => {
    return b.start - a.start || b.end - a.end
  })

  let code = source

  for (const edit of edits) {
    code = code.slice(0, edit.start) + edit.text + code.slice(edit.end)
  }

  return { code, count: replacements.length }
}

function collectFiles(target) {
  if (!fs.existsSync(target)) {
    return []
  }

  const stat = fs.statSync(target)
  if (stat.isFile()) {
    return SOURCE_EXTENSIONS.has(path.extname(target)) ? [target] : []
  }

  const files = fs.readdirSync(target, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(target, entry.name)

    if (entry.isDirectory()) {
      return collectFiles(full)
    }

    return SOURCE_EXTENSIONS.has(path.extname(entry.name)) ? [full] : []
  })

  files.sort()

  return files
}

function main() {
  const args = process.argv.slice(2)
  const targets = args.length > 0 ? args : [path.join(ROOT, 'src')]
  let changed = 0
  let total = 0

  for (const target of targets) {
    for (const file of collectFiles(path.resolve(target))) {
      const source = fs.readFileSync(file, 'utf8')
      const result = transformIsEmpty(source, file)

      if (result.count === 0) {
        continue
      }

      fs.writeFileSync(file, result.code)
      changed += 1
      total += result.count
    }
  }

  console.log(`[codemod-is-empty] rewrote ${total} checks in ${changed} files`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
}
