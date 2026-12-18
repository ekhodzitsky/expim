import { dirname, relative, resolve, sep } from 'node:path'

const apiLayers = new Map([
  ['domain', ['domain']],
  ['report', ['report']],
  ['postgres', ['postgres', 'domain', 'report']],
  ['server', ['server', 'domain']],
])

const external = new Map([
  ['web', /^@angular\//],
  ['postgres', /^(?:node:|pg$|drizzle-orm(?:\/|$))/],
  ['server', /^(?:node:|hono(?:\/|$)|@hono\/node-server(?:\/|$))/],
])

const CONTRACT = '@expim/contract'

function contract(source) {
  return source === CONTRACT || source.startsWith(`${CONTRACT}/`)
}

// Only startup and error translation know the concrete storage implementation.
function connectsToStorage(src, filename) {
  return (
    filename === resolve(src, 'apps/api/src/main.ts') ||
    filename === resolve(src, 'apps/api/src/server/http-error.ts')
  )
}

function specifier(source) {
  if (source.type === 'Literal') return source.value
  if (source.type === 'TemplateLiteral' && !source.expressions.length) {
    return source.quasis[0].value.cooked
  }
}

function under(root, path) {
  const rel = relative(root, path)
  return !!rel && !rel.startsWith('..')
}

function createRoots(src) {
  return {
    packages: {
      web: resolve(src, 'apps/web'),
      api: resolve(src, 'apps/api'),
      contract: resolve(src, 'packages/contract'),
    },
    sources: {
      web: resolve(src, 'apps/web/src'),
      api: resolve(src, 'apps/api/src'),
      contract: resolve(src, 'packages/contract/src'),
    },
  }
}

function packageOf(roots, filename) {
  for (const [name, root] of Object.entries(roots.packages)) {
    if (under(root, filename)) return name
  }
}

function apiLayer(roots, filename) {
  const layer = relative(roots.sources.api, filename).split(sep)[0]
  return layer === 'main.ts' ? 'server' : layer
}

function relativeAllowed({ current, filename, path, roots, src }) {
  const target = resolve(dirname(filename), path)
  if (current === 'web') return under(roots.sources.web, target)
  if (current === 'contract') return under(roots.sources.contract, target)
  if (!under(roots.sources.api, target)) return false
  const targetLayer = apiLayer(roots, target)
  if (apiLayers.get(apiLayer(roots, filename))?.includes(targetLayer)) return true
  return targetLayer === 'postgres' && connectsToStorage(src, filename)
}

function externalAllowed({ current, filename, path, roots }) {
  if (current === 'web') return external.get('web').test(path)
  if (current === 'contract') return false
  return external.get(apiLayer(roots, filename))?.test(path) ?? false
}

function packageAllowed({ current, filename, path, roots }) {
  if (!path.startsWith('.')) return !path.startsWith('@expim/')
  return under(roots.packages[current], resolve(dirname(filename), path))
}

function allowed(request) {
  if (contract(request.path)) return true
  if (!under(request.roots.sources[request.current], request.filename)) {
    return packageAllowed(request)
  }
  return request.path.startsWith('.') ? relativeAllowed(request) : externalAllowed(request)
}

function checkSource(context, roots, source) {
  const filename = context.filename
  const current = packageOf(roots, filename)
  if (!current) return
  const path = specifier(source)
  if (typeof path !== 'string') return
  if (!allowed({ current, filename, path, roots, src: context.cwd })) {
    context.report({ node: source, messageId: 'boundary', data: { layer: current } })
  }
}

export const imports = {
  meta: {
    type: 'problem',
    schema: [],
    messages: { boundary: 'Недопустимая зависимость модуля {{layer}}.' },
  },
  create(context) {
    const roots = createRoots(context.cwd)
    function check(source) {
      checkSource(context, roots, source)
    }
    return {
      'ImportDeclaration, ExportAllDeclaration, ExportNamedDeclaration, ImportExpression'(node) {
        if (node.source) check(node.source)
      },
      TSImportType(node) {
        check(node.source ?? node.argument.literal)
      },
    }
  },
}
