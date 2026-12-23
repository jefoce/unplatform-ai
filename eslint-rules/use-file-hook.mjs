import { isNamingAllowed } from './naming-allowlist.mjs'

const HOOK_NAME = /^use[A-Z]/
const FUNCTION_TYPES = new Set(['ArrowFunctionExpression', 'FunctionExpression'])
const WRAPPER_TYPES = new Set(['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression'])

function unwrap(node) {
  let current = node

  while (current && WRAPPER_TYPES.has(current.type)) {
    current = current.expression
  }

  return current
}

function isFunctionValue(init) {
  const value = unwrap(init)

  return Boolean(value && FUNCTION_TYPES.has(value.type))
}

function collectFunctionBindings(program) {
  const bindings = new Set()

  for (const statement of program.body) {
    const declaration =
      statement.type === 'ExportNamedDeclaration' || statement.type === 'ExportDefaultDeclaration'
        ? statement.declaration
        : statement

    if (!declaration) {
      continue
    }

    if (declaration.type === 'FunctionDeclaration' && declaration.id) {
      bindings.add(declaration.id.name)
    }

    if (declaration.type === 'VariableDeclaration') {
      for (const declarator of declaration.declarations) {
        if (declarator.id.type === 'Identifier' && isFunctionValue(declarator.init)) {
          bindings.add(declarator.id.name)
        }
      }
    }
  }

  return bindings
}

function hasHookExport(program) {
  const bindings = collectFunctionBindings(program)

  for (const statement of program.body) {
    if (statement.type === 'ExportNamedDeclaration') {
      const { declaration } = statement

      if (
        declaration &&
        declaration.type === 'FunctionDeclaration' &&
        declaration.id &&
        HOOK_NAME.test(declaration.id.name)
      ) {
        return true
      }

      if (declaration && declaration.type === 'VariableDeclaration') {
        for (const declarator of declaration.declarations) {
          if (
            declarator.id.type === 'Identifier' &&
            HOOK_NAME.test(declarator.id.name) &&
            isFunctionValue(declarator.init)
          ) {
            return true
          }
        }
      }

      for (const specifier of statement.specifiers) {
        if (specifier.type !== 'ExportSpecifier') {
          continue
        }

        const localName = specifier.local.name
        const exportedName = specifier.exported.name

        if (
          bindings.has(localName) &&
          (HOOK_NAME.test(exportedName) || exportedName === 'default')
        ) {
          return true
        }
      }
    }

    if (statement.type === 'ExportDefaultDeclaration') {
      const { declaration } = statement

      if (
        declaration.type === 'FunctionDeclaration' &&
        declaration.id &&
        HOOK_NAME.test(declaration.id.name)
      ) {
        return true
      }

      if (declaration.type === 'Identifier' && HOOK_NAME.test(declaration.name)) {
        return bindings.has(declaration.name)
      }
    }
  }

  return false
}

function basenameOf(filename) {
  return filename.slice(filename.lastIndexOf('/') + 1)
}

const useFileHook = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      hook: 'A use-* file must export a hook function named use<Name>.',
      jsx: 'A use-* file must not contain JSX.',
    },
  },
  create(context) {
    const filename = context.filename.replaceAll('\\', '/')
    const basename = basenameOf(filename)

    if (
      !basename.startsWith('use-') ||
      !(basename.endsWith('.ts') || basename.endsWith('.tsx')) ||
      isNamingAllowed('useFileHook', filename)
    ) {
      return {}
    }

    let jsxNode = null

    return {
      JSXElement(node) {
        if (!jsxNode) {
          jsxNode = node
        }
      },
      JSXFragment(node) {
        if (!jsxNode) {
          jsxNode = node
        }
      },
      'Program:exit'(node) {
        if (!hasHookExport(node)) {
          context.report({ node, messageId: 'hook' })
        }

        if (jsxNode) {
          context.report({ node: jsxNode, messageId: 'jsx' })
        }
      },
    }
  },
}

export default useFileHook
