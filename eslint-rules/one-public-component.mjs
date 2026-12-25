const COMPONENT_NAME = /^[A-Z][A-Za-z0-9]*[a-z][A-Za-z0-9]*$/
const HOOK_NAME = /^use[A-Z]/
const FUNCTION_TYPES = new Set(['ArrowFunctionExpression', 'FunctionExpression'])

function declarationOf(statement) {
  if (
    statement.type === 'ExportNamedDeclaration' ||
    statement.type === 'ExportDefaultDeclaration'
  ) {
    return statement.declaration
  }

  return statement
}

/** Name of a top-level component statement, null for anything else. */
function componentName(statement) {
  const declaration = declarationOf(statement)

  if (declaration?.type === 'FunctionDeclaration') {
    const name = declaration.id?.name ?? ''

    return COMPONENT_NAME.test(name) ? name : null
  }

  if (declaration?.type !== 'VariableDeclaration') {
    return null
  }

  const [declarator] = declaration.declarations
  const isFunction = FUNCTION_TYPES.has(declarator?.init?.type)
  const isNamed = declarator?.id.type === 'Identifier' && COMPONENT_NAME.test(declarator.id.name)

  return isFunction && isNamed ? declarator.id.name : null
}

/**
 * One public component per file. A private one may stay beside its only parent
 * while it just renders props: no hooks and no second user.
 */
const onePublicComponent = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      public: 'Move {{name}} to its own file. A file exports one component.',
      hook: 'Move {{name}} to its own file. A private component has no hooks.',
      reuse: 'Move {{name}} to its own file. A private component has one parent.',
    },
  },
  create(context) {
    const components = new Map()
    const owners = []

    function currentComponent(node) {
      const statement = context.sourceCode.getAncestors(node)[1]

      return components.get(statement) ?? null
    }

    return {
      Program(program) {
        for (const statement of program.body) {
          const name = componentName(statement)

          if (name !== null) {
            const isPublic = statement.type.startsWith('Export')

            components.set(statement, { name, statement, isPublic, hasHook: false })
          }
        }
      },
      CallExpression(node) {
        const owner = currentComponent(node)

        if (
          owner !== null &&
          node.callee.type === 'Identifier' &&
          HOOK_NAME.test(node.callee.name)
        ) {
          owner.hasHook = true
        }
      },
      JSXOpeningElement(node) {
        const owner = currentComponent(node)

        if (owner !== null && node.name.type === 'JSXIdentifier') {
          owners.push({ parent: owner.name, child: node.name.name })
        }
      },
      'Program:exit'() {
        const all = [...components.values()]
        const publicOnes = all.filter((component) => {
          return component.isPublic
        })

        for (const component of publicOnes.slice(1)) {
          context.report({ node: component.statement, messageId: 'public', data: component })
        }

        if (all.length < 2) {
          return
        }

        for (const component of all) {
          if (component.isPublic) {
            continue
          }

          const parents = new Set(
            owners.flatMap(({ parent, child }) => {
              return child === component.name ? [parent] : []
            }),
          )

          if (component.hasHook) {
            context.report({ node: component.statement, messageId: 'hook', data: component })
          } else if (parents.size > 1) {
            context.report({ node: component.statement, messageId: 'reuse', data: component })
          }
        }
      },
    }
  },
}

export default onePublicComponent
