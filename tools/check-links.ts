import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { uncheckedDirectories } from './constants.ts'

const root = fileURLToPath(new URL('..', import.meta.url))

function markdownFiles(directory: string): string[] {
  const files: string[] = []
  for (const name of readdirSync(directory)) {
    const path = join(directory, name)
    if (statSync(path).isDirectory()) {
      if (!uncheckedDirectories.has(name)) files.push(...markdownFiles(path))
    } else if (name.endsWith('.md') && !/^(?:AGENTS|Backlog)\.md$/.test(name)) {
      files.push(path)
    }
  }
  return files
}

function slug(heading: string): string {
  return heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s/g, '-')
}

function anchors(path: string): Set<string> {
  const text = readFileSync(path, 'utf8').replace(/^```[\s\S]*?^```/gm, '')
  return new Set(
    [...text.matchAll(/^\s{0,3}#{1,6}\s+(.*)$/gm)].map((match) => slug(match[1] ?? '')),
  )
}

const files = markdownFiles(root).map((file) => relative(root, file))
const cachedAnchors = new Map(
  files.map((file) => [resolve(root, file), anchors(resolve(root, file))]),
)
let failures = 0

for (const file of files) {
  const text = readFileSync(resolve(root, file), 'utf8').replace(/^```[\s\S]*?^```/gm, '')
  for (const match of text.matchAll(/\]\(([^)\n]+)\)/g)) {
    const link = match[1] ?? ''
    if (/^(?:https?:|mailto:)/.test(link)) continue
    const [rawPath = '', rawAnchor = ''] = link.split('#')
    const path = rawPath ? decodeURIComponent(rawPath) : file
    const target = path === file ? resolve(root, file) : resolve(root, dirname(file), path)
    if (!existsSync(target)) {
      console.error(`${file}: missing target ${link}`)
      failures++
      continue
    }
    const anchor = decodeURIComponent(rawAnchor)
    if (anchor && target.endsWith('.md') && !cachedAnchors.get(target)?.has(anchor)) {
      console.error(`${file}: missing anchor ${link}`)
      failures++
    }
  }
}

if (failures) process.exitCode = 1
else
  console.log(`${files.length} Markdown files, ${cachedAnchors.size} anchor sets — links checked`)
