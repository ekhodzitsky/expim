import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

import { uncheckedDirectories } from './constants.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
// Checks that every top-level const in a constants module has its own comment and blank line.
function constantsFile(path: string): boolean {
  return (
    path.endsWith('constants.ts') && !path.split('/').some((part) => uncheckedDirectories.has(part))
  )
}

const files = readdirSync(root, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && constantsFile(join(entry.parentPath, entry.name)))
  .map((entry) => join(entry.parentPath, entry.name))

let failures = 0
for (const file of files) {
  const lines = readFileSync(file, 'utf8').split('\n')
  for (const [index, line] of lines.entries()) {
    const match = /^(?:export )?const ([A-Za-z0-9_]+)/.exec(line)
    if (!match) continue
    const comment = lines[index - 1]?.trim() ?? ''
    if (!comment.startsWith('//')) {
      console.error(`${relative(root, file)}: ${match[1]} needs its own preceding comment`)
      failures++
      continue
    }
    let start = index - 1
    while (start > 0 && (lines[start - 1] ?? '').trim().startsWith('//')) start--
    if (start > 0 && (lines[start - 1] ?? '').trim() !== '') {
      console.error(`${relative(root, file)}: ${match[1]} needs a blank line before its comment`)
      failures++
    }
  }
}
if (failures) process.exitCode = 1
else console.log(`${files.length} constant files follow the per-constant comment rule`)
