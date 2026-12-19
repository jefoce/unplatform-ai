#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import ts from 'typescript'

import {
  isPlainArrayOrStringType,
  isSkippedCollectionReceiver,
  isSkippedFactoryChain,
  isUniqueSkippedIdentifier,
} from '../eslint-rules/is-empty-skip.mjs'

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

function tsChainNamesOf(node) {
  const names = []
  let current = node

  while (current) {
    if (ts.isParenthesizedExpression(current) || ts.isNonNullExpression(current)) {
      current = current.expression
      continue
    }

    if (
      ts.isAsExpression(current) ||
      ts.isTypeAssertionExpression(current) ||
      ts.isSatisfiesExpression(current)
    ) {
      current = current.expression
      continue
    }

    if (ts.isPropertyAccessExpression(current)) {
      names.unshift(current.name.text)
      current = current.expression
      continue
    }

    if (ts.isElementAccessExpression(current)) {
      const argument = current.argumentExpression
      if (ts.isStringLiteral(argument) || ts.isNoSubstitutionTemplateLiteral(argument)) {
        names.unshift(argument.text)
      }
      current = current.expression
      continue
    }

    if (ts.isIdentifier(current)) {
      names.unshift(current.text)
      break
    }

    if (ts.isCallExpression(current)) {
      const name = tsCalleeFinalName(current.expression)
      if (name !== '') {
        names.unshift(name)
      }
      current = ts.isPropertyAccessExpression(current.expression)
        ? current.expression.expression
        : null
      continue
    }

    break
  }

  return names
}

function tsCalleeFinalName(callee) {
  if (!callee) {
    return ''
  }

  if (ts.isIdentifier(callee)) {
    return callee.text
  }

  if (ts.isPropertyAccessExpression(callee)) {
    return callee.name.text
  }

  if (
    ts.isElementAccessExpression(callee) &&
    (ts.isStringLiteral(callee.argumentExpression) ||
      ts.isNoSubstitutionTemplateLiteral(callee.argumentExpression))
  ) {
    return callee.argumentExpression.text
  }

  return ''
}

function tsPropertyNameOf(node) {
  if (ts.isPropertyAccessExpression(node)) {
    return node.name.text
  }

  if (
    ts.isElementAccessExpression(node) &&
    (ts.isStringLiteral(node.argumentExpression) ||
      ts.isNoSubstitutionTemplateLiteral(node.argumentExpression))
  ) {
    return node.argumentExpression.text
  }

  return ''
}

function tsHasOptionalLink(node) {
  let current = node

  while (current) {
    if (ts.isParenthesizedExpression(current) || ts.isNonNullExpression(current)) {
      current = current.expression
      continue
    }

    if (
      ts.isAsExpression(current) ||
      ts.isTypeAssertionExpression(current) ||
      ts.isSatisfiesExpression(current)
    ) {
      current = current.expression
      continue
    }

    if (
      ts.isPropertyAccessExpression(current) ||
      ts.isElementAccessExpression(current) ||
      ts.isCallExpression(current)
    ) {
      if (current.questionDotToken) {
        return true
      }

      current = current.expression
      continue
    }

    break
  }

  return false
}

function tsMemberInfo(node, ctx, sourceFile) {
  const propertyName = tsPropertyNameOf(node)
  const chainNames = tsChainNamesOf(node.expression)
  let hasSkippedType = false
  let current = node.expression

  while (current) {
    if (ts.isParenthesizedExpression(current) || ts.isNonNullExpression(current)) {
      current = current.expression
      continue
    }

    if (
      ts.isAsExpression(current) ||
      ts.isTypeAssertionExpression(current) ||
      ts.isSatisfiesExpression(current)
    ) {
      const annotation = current.type.getText(sourceFile)
      if (annotation !== '' && !isPlainArrayOrStringType(annotation, ctx.aliases)) {
        hasSkippedType = true
      }

      current = current.expression
      continue
    }

    if (
      (ts.isPropertyAccessExpression(current) ||
        ts.isElementAccessExpression(current) ||
        ts.isCallExpression(current)) &&
      current.questionDotToken
    ) {
      hasSkippedType = true
    }

    if (ts.isPropertyAccessExpression(current) || ts.isElementAccessExpression(current)) {
      current = current.expression
      continue
    }

    break
  }

  return { chainNames, propertyName, calleeName: '', hasSkippedType }
}

function classifyTsExpression(rawNode, ctx, sourceFile) {
  let node = unwrapParens(rawNode)

  while (node) {
    if (ts.isNonNullExpression(node)) {
      node = unwrapParens(node.expression)
      continue
    }

    if (
      ts.isAsExpression(node) ||
      ts.isTypeAssertionExpression(node) ||
      ts.isSatisfiesExpression(node)
    ) {
      const annotation = node.type.getText(sourceFile)
      if (annotation !== '' && !isPlainArrayOrStringType(annotation, ctx.aliases)) {
        return 'skip'
      }

      node = unwrapParens(node.expression)
      continue
    }

    break
  }

  if (!node) {
    return 'plain'
  }

  if (tsHasOptionalLink(node)) {
    return 'skip'
  }

  if (ts.isIdentifier(node)) {
    if (
      node.text === 'arguments' ||
      ctx.skippedNames.has(node.text) ||
      isUniqueSkippedIdentifier(node.text)
    ) {
      return 'skip'
    }

    if (ctx.functionNames.has(node.text)) {
      return 'function'
    }

    return 'plain'
  }

  if (ts.isFunctionExpression(node) || ts.isArrowFunction(node) || ts.isClassExpression(node)) {
    return 'function'
  }

  if (
    ts.isStringLiteral(node) ||
    ts.isNoSubstitutionTemplateLiteral(node) ||
    ts.isTemplateExpression(node)
  ) {
    return 'plain'
  }

  if (
    ts.isNumericLiteral(node) ||
    ts.isBigIntLiteral(node) ||
    ts.isRegularExpressionLiteral(node) ||
    node.kind === ts.SyntaxKind.TrueKeyword ||
    node.kind === ts.SyntaxKind.FalseKeyword ||
    node.kind === ts.SyntaxKind.NullKeyword
  ) {
    return 'skip'
  }

  if (ts.isArrayLiteralExpression(node)) {
    return 'plain'
  }

  if (ts.isObjectLiteralExpression(node)) {
    return 'skip'
  }

  if (ts.isNewExpression(node)) {
    return tsCalleeFinalName(node.expression) === 'Array' ? 'plain' : 'skip'
  }

  if (ts.isCallExpression(node)) {
    const callee = tsCalleeFinalName(node.expression)
    const chainNames = tsChainNamesOf(node.expression)

    if (isSkippedCollectionReceiver({ chainNames, propertyName: '', calleeName: callee })) {
      return 'skip'
    }

    if (isSkippedFactoryChain(chainNames)) {
      return 'skip'
    }

    return 'plain'
  }

  if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
    const info = tsMemberInfo(node, ctx, sourceFile)

    if (info.hasSkippedType) {
      return 'skip'
    }

    if (isSkippedCollectionReceiver(info)) {
      return 'skip'
    }

    return 'plain'
  }

  if (ts.isBinaryExpression(node)) {
    const operator = node.operatorToken.kind

    if (operator === ts.SyntaxKind.CommaToken) {
      return classifyTsExpression(node.right, ctx, sourceFile)
    }

    if (
      operator === ts.SyntaxKind.QuestionQuestionToken ||
      operator === ts.SyntaxKind.BarBarToken ||
      operator === ts.SyntaxKind.AmpersandAmpersandToken
    ) {
      if (
        classifyTsExpression(node.left, ctx, sourceFile) !== 'plain' ||
        classifyTsExpression(node.right, ctx, sourceFile) !== 'plain'
      ) {
        return 'skip'
      }
    }

    return 'plain'
  }

  if (ts.isConditionalExpression(node)) {
    if (
      classifyTsExpression(node.whenTrue, ctx, sourceFile) !== 'plain' ||
      classifyTsExpression(node.whenFalse, ctx, sourceFile) !== 'plain'
    ) {
      return 'skip'
    }

    return 'plain'
  }

  if (ts.isPrefixUnaryExpression(node)) {
    return node.operator === ts.SyntaxKind.TypeOfKeyword ? 'plain' : 'skip'
  }

  return 'plain'
}

function jsDocParamType(functionNode, name, sourceFile) {
  for (const doc of functionNode.jsDoc ?? []) {
    for (const tag of doc.tags ?? []) {
      if (
        ts.isJSDocParameterTag(tag) &&
        tag.name.getText(sourceFile) === name &&
        tag.typeExpression?.type
      ) {
        return tag.typeExpression.type.getText(sourceFile)
      }
    }
  }

  return ''
}

function jsDocVariableType(node, sourceFile) {
  const statement = node.parent?.parent

  if (!statement || !ts.isVariableStatement(statement)) {
    return ''
  }

  for (const doc of statement.jsDoc ?? []) {
    for (const tag of doc.tags ?? []) {
      if (ts.isJSDocTypeTag(tag) && tag.typeExpression?.type) {
        return tag.typeExpression.type.getText(sourceFile)
      }
    }
  }

  return ''
}

function collectTsSkipInfo(sourceFile) {
  const aliases = new Map()
  const declarations = []
  const params = []
  const skippedNames = new Set()
  const functionNames = new Set()

  function visit(node) {
    if (ts.isTypeAliasDeclaration(node)) {
      aliases.set(node.name.text, node.type.getText(sourceFile))
    }

    if ((ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) && node.name) {
      functionNames.add(node.name.text)
    }

    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      let annotation = node.type ? node.type.getText(sourceFile) : ''
      if (annotation === '') {
        annotation = jsDocVariableType(node, sourceFile)
      }

      declarations.push({ name: node.name.text, annotation, init: node.initializer })
    }

    if (ts.isFunctionLike(node) && node.parameters) {
      for (const param of node.parameters) {
        const target = ts.isAssignmentPattern(param) ? param.left : param
        if (!ts.isIdentifier(target.name)) {
          continue
        }

        let annotation = target.type ? target.type.getText(sourceFile) : ''
        if (annotation === '') {
          annotation = jsDocParamType(node, target.name.text, sourceFile)
        }
        if (annotation !== '') {
          params.push({ name: target.name.text, annotation })
        }
      }
    }

    ts.forEachChild(node, visit)
  }

  visit(sourceFile)

  for (const param of params) {
    if (!isPlainArrayOrStringType(param.annotation, aliases)) {
      skippedNames.add(param.name)
    }
  }

  const pending = []

  for (const declaration of declarations) {
    if (declaration.annotation !== '') {
      if (!isPlainArrayOrStringType(declaration.annotation, aliases)) {
        skippedNames.add(declaration.name)
      }
      continue
    }

    pending.push(declaration)
  }

  const ctx = { skippedNames, functionNames, aliases, sourceFile }

  for (let pass = 0; pass < 3; pass += 1) {
    let changed = false

    for (const declaration of pending) {
      if (
        skippedNames.has(declaration.name) ||
        functionNames.has(declaration.name) ||
        !declaration.init
      ) {
        continue
      }

      const kind = classifyTsExpression(declaration.init, ctx, sourceFile)

      if (kind === 'skip') {
        skippedNames.add(declaration.name)
        changed = true
      } else if (kind === 'function') {
        functionNames.add(declaration.name)
        changed = true
      }
    }

    if (!changed) {
      break
    }
  }

  return ctx
}

function isSkippedReceiver(node, skipInfo, sourceFile) {
  const kind = classifyTsExpression(node, skipInfo, sourceFile)

  return kind === 'skip' || kind === 'function'
}

function collectReplacements(sourceFile, skipInfo) {
  const replacements = []

  function visit(node) {
    if (ts.isBinaryExpression(node)) {
      const operator = operatorOf(node.operatorToken.kind)
      const right = unwrapParens(node.right)
      const left = unwrapParens(node.left)

      if (
        operator !== null &&
        isLengthMember(left) &&
        ts.isNumericLiteral(right) &&
        right.getText(sourceFile) === '0' &&
        !isSkippedReceiver(left.expression, skipInfo, sourceFile)
      ) {
        const receiver = receiverText(left, sourceFile)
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
  const skipInfo = collectTsSkipInfo(sourceFile)
  const replacements = collectReplacements(sourceFile, skipInfo)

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
