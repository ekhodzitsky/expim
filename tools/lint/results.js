import ts from 'typescript'

function isOutcome(checker, type) {
  if (!type.isUnion()) return false
  let success = false
  let failure = false
  for (const part of type.types) {
    const ok = part.getProperty('ok')
    if (!ok) continue
    const flag = checker.getTypeOfSymbol(ok)
    if (!(flag.flags & ts.TypeFlags.BooleanLiteral)) continue
    if (checker.typeToString(flag) === 'true') success = true
    else if (part.getProperty('error')) failure = true
  }
  return success && failure
}

function containsOutcome(checker, type, seen = new Set()) {
  const resolved = checker.getAwaitedType(type)
  if (!resolved || seen.has(resolved)) return false
  seen.add(resolved)
  if (isOutcome(checker, resolved)) return true
  // A discarded Promise.all discards each element of its tuple or array.
  if (resolved.isUnion()) return resolved.types.some((part) => containsOutcome(checker, part, seen))
  if (checker.isArrayType(resolved) || checker.isTupleType(resolved))
    return checker.getTypeArguments(resolved).some((item) => containsOutcome(checker, item, seen))
  return false
}

function requiredOutcome(checker, type) {
  // Optional results may be narrowed by presence before they are forwarded.
  const optional =
    type.isUnion() &&
    type.types.some((part) => part.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined))
  return !optional && isOutcome(checker, type)
}

export const results = {
  meta: {
    type: 'problem',
    schema: [],
    messages: { ignored: 'Сохраните тип результата и обработайте отказ операции.' },
  },
  create(context) {
    const { getTypeAtLocation, program } = context.sourceCode.parserServices
    const checker = program.getTypeChecker()
    function inspect(node) {
      if (containsOutcome(checker, getTypeAtLocation(node)))
        context.report({ node, messageId: 'ignored' })
    }
    function inspectAssignment(target, value) {
      if (value && getTypeAtLocation(target).flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown))
        inspect(value)
    }
    return {
      ExpressionStatement(node) {
        if (node.expression.type !== 'AssignmentExpression') inspect(node.expression)
      },
      'UnaryExpression[operator="void"]'(node) {
        inspect(node.argument)
      },
      'IfStatement, ConditionalExpression'(node) {
        if (requiredOutcome(checker, getTypeAtLocation(node.test))) inspect(node.test)
      },
      VariableDeclarator(node) {
        if (node.id.typeAnnotation) inspectAssignment(node.id, node.init)
      },
      'AssignmentExpression[operator="="]'(node) {
        inspectAssignment(node.left, node.right)
      },
    }
  },
}
