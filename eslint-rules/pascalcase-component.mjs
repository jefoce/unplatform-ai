import { isNamingAllowed } from './naming-allowlist.mjs'

const PASCAL_CASE = /^[A-Z][A-Za-z0-9]*$/
const WRAPPER_TYPES = new Set(['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression'])
const COMPONENT_CALLS = new Set(['memo', 'forwardRef'])

/**
 * A .tsx file under src outside src/app must be named after its main component export:
 * the default exported component if present, else the first PascalCase function, class
 * or component-valued const export. Helper modules with only lowercase JSX exports stay valid.
 */
function isPascalCaseName(name) {
  return PASCAL_CASE.test(name) && /[a-z]/.test(name)
}

function unwrap(node) {
  let current = node

  while (current && WRAPPER_TYPES.has(current.type)) {
    current = current.expression
  }

  return current
}

function isComponentCall(node) {
  const callee = unwrap(node.callee)

  if (!callee) {
    return false
  }

  if (callee.type === 'Identifier') {
    return COMPONENT_CALLS.has(callee.name)
  }

  return (
    callee.type === 'MemberExpression' &&
    callee.property.type === 'Identifier' &&
    COMPONENT_CALLS.has(callee.property.name)
  )
}

function isComponentValue(node) {
  const value = unwrap(node)

  if (!value) {
    return false
  }

  if (value.type === 'ArrowFunctionExpression' || value.type === 'FunctionExpression') {
    return true
  }

  return value.type === 'CallExpression' && isComponentCall(value)
}

function collectLocalKind(program) {
  const locals = new Map()

  for (const statement of program.body) {
    const declaration =
      statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement

    if (!declaration) {
      continue
    }

    if (declaration.type === 'FunctionDeclaration' || declaration.type === 'ClassDeclaration') {
      if (declaration.id) {
        locals.set(declaration.id.name, isPascalCaseName(declaration.id.name))
      }

      continue
    }

    if (declaration.type === 'VariableDeclaration') {
      for (const declarator of declaration.declarations) {
        if (declarator.id.type === 'Identifier') {
          locals.set(
            declarator.id.name,
            isPascalCaseName(declarator.id.name) && isComponentValue(declarator.init),
          )
        }
      }

      continue
    }

    if (
      declaration.type === 'TSInterfaceDeclaration' ||
      declaration.type === 'TSTypeAliasDeclaration' ||
      declaration.type === 'TSEnumDeclaration'
    ) {
      locals.set(declaration.id.name, false)
    }
  }

  return locals
}

function isLocalComponent(name, locals) {
  if (locals.has(name)) {
    return locals.get(name)
  }

  return isPascalCaseName(name)
}

function exportedNameOf(specifier) {
  if (specifier.exported.type === 'Identifier') {
    return specifier.exported.name
  }

  return specifier.exported.value
}

function componentNamesOfDeclaration(declaration) {
  if (
    (declaration.type === 'FunctionDeclaration' || declaration.type === 'ClassDeclaration') &&
    declaration.id &&
    isPascalCaseName(declaration.id.name)
  ) {
    return [declaration.id.name]
  }

  if (declaration.type !== 'VariableDeclaration') {
    return []
  }

  return declaration.declarations.flatMap((declarator) => {
    if (declarator.id.type !== 'Identifier' || !isPascalCaseName(declarator.id.name)) {
      return []
    }

    return isComponentValue(declarator.init) ? [declarator.id.name] : []
  })
}

function defaultComponentName(declaration, locals) {
  const node = unwrap(declaration)

  if (!node) {
    return null
  }

  if (node.type === 'Identifier') {
    return isLocalComponent(node.name, locals) ? node.name : null
  }

  if (
    (node.type === 'FunctionDeclaration' ||
      node.type === 'ClassDeclaration' ||
      node.type === 'FunctionExpression') &&
    node.id &&
    isPascalCaseName(node.id.name)
  ) {
    return node.id.name
  }

  if (node.type !== 'CallExpression') {
    return null
  }

  const [first] = node.arguments

  return defaultComponentName(first, locals)
}

function mainComponentName(program) {
  const locals = collectLocalKind(program)
  let defaultName = null
  const namedNames = []

  for (const statement of program.body) {
    if (statement.type === 'ExportDefaultDeclaration') {
      const resolved = defaultComponentName(statement.declaration, locals)

      if (resolved !== null && defaultName === null) {
        defaultName = resolved
      }

      continue
    }

    if (statement.type !== 'ExportNamedDeclaration' || statement.exportKind === 'type') {
      continue
    }

    if (statement.declaration) {
      namedNames.push(...componentNamesOfDeclaration(statement.declaration))
    }

    for (const specifier of statement.specifiers) {
      if (specifier.type !== 'ExportSpecifier' || specifier.exportKind === 'type') {
        continue
      }

      const exported = exportedNameOf(specifier)
      const local = specifier.local.name

      if (exported === 'default') {
        if (defaultName === null && isLocalComponent(local, locals)) {
          defaultName = local
        }

        continue
      }

      if (isPascalCaseName(exported) && isLocalComponent(local, locals)) {
        namedNames.push(exported)
      }
    }
  }

  if (defaultName !== null) {
    return defaultName
  }

  return namedNames.length > 0 ? namedNames[0] : null
}

function isAppRoute(filename) {
  return /(^|\/)src\/app\//.test(filename)
}

const pascalcaseComponent = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      filename: 'A .tsx file whose main component export is {{name}} must be named {{name}}.tsx.',
      name: 'A PascalCase .tsx file must export its same-named component {{name}}.',
    },
  },
  create(context) {
    const filename = context.filename.replaceAll('\\', '/')
    const basename = filename.slice(filename.lastIndexOf('/') + 1)

    if (
      !basename.endsWith('.tsx') ||
      isNamingAllowed('pascalcaseComponent', filename) ||
      isAppRoute(filename)
    ) {
      return {}
    }

    const name = basename.slice(0, -'.tsx'.length)

    if (!/^[A-Z]/.test(name)) {
      return {
        'Program:exit'(node) {
          const mainName = mainComponentName(node)

          if (mainName === null || mainName === name) {
            return
          }

          context.report({
            node,
            messageId: 'filename',
            data: { name: mainName },
          })
        },
      }
    }

    let matched = false
    let firstExport = null

    function recordExport(node) {
      if (!firstExport) {
        firstExport = node
      }
    }

    function declarationMatches(declaration) {
      if (!declaration) {
        return false
      }

      if (
        (declaration.type === 'FunctionDeclaration' || declaration.type === 'ClassDeclaration') &&
        declaration.id !== null
      ) {
        return declaration.id.name === name
      }

      if (declaration.type !== 'VariableDeclaration' || declaration.declarations.length !== 1) {
        return false
      }

      const [declarator] = declaration.declarations

      return declarator.id.type === 'Identifier' && declarator.id.name === name
    }

    function specifierMatches(specifier) {
      if (specifier.type !== 'ExportSpecifier') {
        return false
      }

      if (specifier.local.name !== name) {
        return false
      }

      return specifier.exported.name === name || specifier.exported.name === 'default'
    }

    return {
      ExportNamedDeclaration(node) {
        if (declarationMatches(node.declaration)) {
          matched = true
        } else if (node.declaration || node.specifiers.length === 0) {
          recordExport(node)
        }

        for (const specifier of node.specifiers) {
          if (specifierMatches(specifier)) {
            matched = true
          } else {
            recordExport(node)
          }
        }
      },
      ExportDefaultDeclaration(node) {
        const { declaration } = node
        const matches =
          (declaration.type === 'FunctionDeclaration' || declaration.type === 'ClassDeclaration') &&
          declaration.id !== null &&
          declaration.id.name === name

        if (matches || (declaration.type === 'Identifier' && declaration.name === name)) {
          matched = true
          return
        }

        recordExport(node)
      },
      'Program:exit'(node) {
        if (matched) {
          return
        }

        context.report({
          node: firstExport ?? node,
          messageId: 'name',
          data: { name },
        })
      },
    }
  },
}

export default pascalcaseComponent
