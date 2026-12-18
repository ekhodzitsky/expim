export const typeLayout = {
  meta: {
    type: 'layout',
    schema: [],
    messages: {
      multiline: 'Разместите каждое свойство и закрывающую скобку на отдельных строках.',
    },
  },

  create(context) {
    return {
      'TSTypeLiteral, TSInterfaceBody'(node) {
        const members = node.members ?? node.body
        if (!members.length) return
        let previousEnd = node.loc.start.line
        for (const member of members) {
          if (member.loc.start.line <= previousEnd) {
            context.report({ node, messageId: 'multiline' })
            return
          }
          previousEnd = member.loc.end.line
        }
        if (node.loc.end.line <= previousEnd) context.report({ node, messageId: 'multiline' })
      },
    }
  },
}
