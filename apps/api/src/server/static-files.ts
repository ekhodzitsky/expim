import { existsSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

import { serveStatic } from '@hono/node-server/serve-static'
import type { Context, Hono } from 'hono'

import {
  ASSETS,
  ASSET_DIRECTORY,
  SITE_ROOT,
  STATIC_INDEX,
  STATIC_ROOT,
} from './server-constants.ts'

function publicAsset(c: Context, assetRoot: string): boolean {
  let name: string
  try {
    name = decodeURIComponent(c.req.path.slice(ASSETS.length))
  } catch {
    return false
  }
  // Reject directories, backslashes and malformed escapes before resolving any path.
  if (!name || name.endsWith('/') || name.includes('\\')) return false
  if (name.toLowerCase().split('/').includes(STATIC_INDEX)) return false
  try {
    // Resolve, then require that the real path stays inside the exposed asset root.
    const file = resolve(assetRoot, name)
    const rel = relative(assetRoot, file)
    return !!rel && !rel.startsWith('..') && statSync(file).isFile()
  } catch {
    return false
  }
}

// Serve only the public entry and the asset subtree; other files stay hidden.
export function registerStatic(app: Hono, root: string | undefined): void {
  const siteRoot = root ?? STATIC_ROOT
  if (!existsSync(siteRoot)) return
  app.get(SITE_ROOT, serveStatic({ root: siteRoot, path: STATIC_INDEX }))
  const assetRoot = root ? join(root, ASSET_DIRECTORY) : STATIC_ROOT
  app.get(
    `${ASSETS}*`,
    (c, next) => (publicAsset(c, assetRoot) ? next() : c.notFound()),
    serveStatic({
      root: assetRoot,
      rewriteRequestPath: (path) => path.slice(ASSETS.length),
    }),
  )
}
