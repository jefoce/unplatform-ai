import { isNamingAllowed } from './naming-allowlist.mjs'

const pascalcaseComponent = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      name: 'A PascalCase .tsx file must export its same-named component {{name}}.',
    },
  },
  create(context) {
    const filename = context.filename.replaceAll('\\', '/')
    const basename = filename.slice(filename.lastIndexOf('/') + 1)

    if (!basename.endsWith('.tsx')) {
      return {}
    }

    const name = basename.slice(0, -'.tsx'.length)

    if (!/^[A-Z]/.test(name) || isNamingAllowed('pascalcaseComponent', filename)) {
      return {}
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
