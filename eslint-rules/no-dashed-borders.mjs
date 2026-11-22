const DASHED_PATTERN = /\b(?:dashed|dotted)\b/

function isClassNameAttribute(node) {
  return node.name.type === 'JSXIdentifier' && node.name.name === 'className'
}

const noDashedBorders = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      dashed: 'Use a solid 1px border. Dashed and dotted styles are not allowed.',
    },
  },
  create(context) {
    let classNameDepth = 0

    function check(node) {
      const text = node.type === 'TemplateElement' ? (node.value.cooked ?? '') : node.value

      if (typeof text === 'string' && DASHED_PATTERN.test(text)) {
        context.report({ node, messageId: 'dashed' })
      }
    }

    return {
      JSXAttribute(node) {
        if (isClassNameAttribute(node)) {
          classNameDepth += 1
        }
      },
      'JSXAttribute:exit'(node) {
        if (isClassNameAttribute(node)) {
          classNameDepth -= 1
        }
      },
      Literal(node) {
        if (classNameDepth > 0 && typeof node.value === 'string') {
          check(node)
        }
      },
      TemplateElement(node) {
        if (classNameDepth > 0) {
          check(node)
        }
      },
    }
  },
}

export default noDashedBorders
