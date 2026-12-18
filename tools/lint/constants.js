function frozen(node) {
  return (
    node.type === 'CallExpression' &&
    node.callee.object?.name === 'Object' &&
    node.callee.property?.name === 'freeze'
  )
}

function nested(node) {
  if (frozen(node)) return node.arguments.some(literal)
  if (node.type === 'SpreadElement') return literal(node.argument)
  if (node.type === 'UnaryExpression' && node.operator === '-') return literal(node.argument)
  if (node.type === 'TSAsExpression' || node.type === 'TSSatisfiesExpression')
    return literal(node.expression)
  if (node.type === 'ArrayExpression') return node.elements.some((item) => item && literal(item))
  if (node.type === 'ObjectExpression')
    return node.properties.some((p) => literal(p.type === 'Property' ? p.value : p))
  return false
}

function literal(node) {
  if (node.type === 'TemplateLiteral') return !node.expressions.length
  if (node.type === 'Literal' && node.value === '' && node.parent?.type === 'Property') return false
  if (node.type === 'Literal')
    return ['number', 'bigint', 'string'].includes(typeof node.value) || !!node.regex
  return nested(node)
}

export const constants = {
  meta: {
    type: 'problem',
    schema: [],
    messages: { location: 'Вынесите константу в файл констант своего модуля.' },
  },
  create(context) {
    return {
      'ReturnStatement > ObjectExpression, ArrowFunctionExpression > ObjectExpression'(node) {
        if (literal(node)) context.report({ node, messageId: 'location' })
      },
      PropertyDefinition(node) {
        if (node.value && literal(node.value)) context.report({ node, messageId: 'location' })
      },
      'CallExpression[callee.name="fetch"]'(node) {
        const [url] = node.arguments
        if (url && literal(url)) context.report({ node: url, messageId: 'location' })
      },
      'VariableDeclaration[kind="const"] > VariableDeclarator'(node) {
        if (node.init && literal(node.init)) context.report({ node, messageId: 'location' })
      },
    }
  },
}

export const comparisonConstants = {
  meta: {
    type: 'problem',
    schema: [],
    messages: { location: 'В сравнении используйте именованную числовую константу.' },
  },
  create(context) {
    return {
      'BinaryExpression[operator=/^(===|!==|<|>|<=|>=)$/]'(node) {
        for (const operand of [node.left, node.right]) {
          const value = operand.type === 'UnaryExpression' ? operand.argument.value : operand.value
          if (
            (typeof value === 'number' || typeof value === 'bigint') &&
            Math.abs(Number(value)) > 1
          )
            context.report({ node: operand, messageId: 'location' })
        }
      },
    }
  },
}
