import { basename } from 'node:path'

const plainFile = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*\.ts$/
const pascalCase = /^[A-Z][A-Za-z0-9]*$/

function classFile(name) {
  const stem = name
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
  return `${stem}.ts`
}

export const fileNames = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      format: 'Используйте имя файла в kebab-case с расширением .ts.',
      classFormat: 'Укажите имя класса в PascalCase, чтобы связать его с именем файла.',
      className: 'Класс {{name}} должен находиться в файле {{expected}}.',
    },
  },

  create(context) {
    const file = basename(context.filename)
    let hasClass = false

    function checkClass(node) {
      hasClass = true
      const binding = node.parent.type === 'VariableDeclarator' ? node.parent.id : undefined
      const name = node.id?.name ?? binding?.name
      if (!name || !pascalCase.test(name)) {
        context.report({ node, messageId: 'classFormat' })
        return
      }

      const expected = classFile(name)
      if (file !== expected)
        context.report({ node, messageId: 'className', data: { name, expected } })
    }

    return {
      ClassDeclaration: checkClass,
      ClassExpression: checkClass,
      'Program:exit'(node) {
        if (!hasClass && !plainFile.test(file)) context.report({ node, messageId: 'format' })
      },
    }
  },
}
