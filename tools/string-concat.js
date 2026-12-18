import ts from 'typescript'

// prefer-template only catches expressions that contain a literal.
export const stringConcat = {
  meta: {
    type: 'problem',
    schema: [],
    messages: { concat: 'Для объединения строк используйте шаблонный литерал.' },
  },
  create(context) {
    const { getTypeAtLocation } = context.sourceCode.parserServices
    return {
      'BinaryExpression[operator="+"], AssignmentExpression[operator="+="]'(node) {
        if (getTypeAtLocation(node).flags & ts.TypeFlags.StringLike) {
          context.report({ node, messageId: 'concat' })
        }
      },
    }
  },
}
