function level(source, node) {
  const name = node.source.value
  if (source.getTokenBefore(node.source)?.value === 'import') return 0
  if (name.startsWith('node:')) return 1
  if (!name.startsWith('.')) return 2
  return name.startsWith('../') ? 3 : 4
}

export const importLayout = {
  meta: {
    type: 'layout',
    schema: [],
    messages: {
      order:
        'Расположите импорты по уровням: побочные, Node.js, пакеты, соседние модули, текущий каталог.',
      spacing: 'Разделяйте группы импортов пустой строкой и сохраняйте каждую группу непрерывной.',
    },
  },

  create(context) {
    return {
      Program(node) {
        const imports = node.body.filter((statement) => statement.type === 'ImportDeclaration')
        for (const [index, current] of imports.entries()) {
          const previous = imports[index - 1]
          if (!previous) continue
          const group = level(context.sourceCode, current)
          const preceding = level(context.sourceCode, previous)
          const blank = context.sourceCode.lines
            .slice(previous.loc.end.line, current.loc.start.line - 1)
            .some((line) => !line.trim())
          if (group < preceding) context.report({ node: current, messageId: 'order' })
          else if (blank !== (group !== preceding))
            context.report({ node: current, messageId: 'spacing' })
        }
      },
    }
  },
}
