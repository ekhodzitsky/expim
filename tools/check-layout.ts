import { readdirSync } from 'node:fs'
import { join } from 'node:path'

import { localPlan, maxFilesPerDirectory, uncheckedDirectories } from './constants.ts'

function check(directory: string) {
  const entries = readdirSync(directory, { withFileTypes: true })
  let count = 0
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!uncheckedDirectories.has(entry.name)) {
        check(join(directory, entry.name))
      }
    } else if (entry.name !== localPlan) count++
  }
  if (count > maxFilesPerDirectory) {
    throw new Error(`${directory}: ${count} файлов при лимите ${maxFilesPerDirectory}`)
  }
}

check('.')
