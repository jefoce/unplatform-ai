function isLengthMember(node) {
  return (
    node.type === 'MemberExpression' &&
    !node.computed &&
    !node.optional &&
    node.property.type === 'Identifier' &&
    node.property.name === 'length'
  )
}

function isZeroLiteral(node) {
  return node.type === 'Literal' && node.value === 0 && node.bigint === undefined
}

const preferIsEmpty = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      useIsEmpty: 'Use isEmpty({{receiver}}) instead of {{receiver}}.length === 0.',
      useNotEmpty: 'Use !isEmpty({{receiver}}) instead of {{receiver}}.length {{operator}} 0.',
    },
  },
  create(context) {
    const sourceCode = context.sourceCode

    return {
      BinaryExpression(node) {
        const operator = node.operator
        if (operator !== '===' && operator !== '!==' && operator !== '>') {
          return
        }

        if (!isLengthMember(node.left) || !isZeroLiteral(node.right)) {
          return
        }

        const receiver = sourceCode.getText(node.left.object)

        if (operator === '===') {
          context.report({ node, messageId: 'useIsEmpty', data: { receiver } })
          return
        }

        context.report({
          node,
          messageId: 'useNotEmpty',
          data: { receiver, operator },
        })
      },
    }
  },
}

export default preferIsEmpty
