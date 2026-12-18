import { UUID_PATTERN } from '@expim/contract/constants'

import { TLS_ERROR } from '../src/postgres/postgres-tls-constants.ts'
import { Database } from '../src/postgres/database.ts'
import { MESSAGE } from '../src/postgres/constants.ts'

import {
  ACTION,
  ARCHIVE_TIMEOUT,
  ARCHIVE_TIMEOUT_CONFIG,
  DUMP_ERROR,
  FAILURE,
  USAGE,
} from './db-constants.ts'
import { Archive } from './maintenance/archive.ts'
import { BackupFile } from './maintenance/backup-file.ts'

async function archive(db: Database, repair: boolean) {
  using file = new BackupFile(new Archive(db.url))
  try {
    if (repair) {
      // Keep a verified recovery point even if rebuilding or committing fails.
      await db.rebuild(async (snapshot) => file.save(snapshot))
      console.log('Распределения FIFO восстановлены.')
    } else {
      await db.backup(async (snapshot) => file.capture(snapshot))
      file.publish()
    }
  } finally {
    if (file.published) console.log('Резервная копия:', file.path)
  }
}

function options([command, oldId, ...extra]: string[]) {
  const activation = command === ACTION.activateRestored
  if (!command || !Object.values(ACTION).some((action) => action === command) || extra.length) {
    throw new Error(USAGE)
  }
  const expectedId = oldId?.toLowerCase()
  if (activation ? !expectedId || !UUID_PATTERN.test(expectedId) : expectedId !== undefined) {
    throw new Error(USAGE)
  }
  return { command, expectedId }
}

async function run(args: string[]) {
  const { command, expectedId } = options(args)
  const url = process.env.DATABASE_URL
  if (!url) throw new Error(MESSAGE.connection)
  const db = new Database(url)
  try {
    if (expectedId !== undefined) {
      const newId = await db.activateRestored(expectedId)
      console.log('Восстановленная база активирована с новым UUID:', newId)
    } else if (command === ACTION.verify) await db.verify()
    else await archive(db, command === ACTION.rebuild)
    console.log('Целостность первичных данных и распределений FIFO подтверждена.')
  } finally {
    await db.close()
  }
}

try {
  const [, , ...args] = process.argv
  await run(args)
} catch (error) {
  const known = [
    ...Object.values(TLS_ERROR),
    USAGE,
    MESSAGE.connection,
    DUMP_ERROR,
    ARCHIVE_TIMEOUT,
    ARCHIVE_TIMEOUT_CONFIG,
  ]
  console.error(
    'EXPIM:',
    error instanceof Error && known.includes(error.message) ? error.message : FAILURE,
  )
  process.exitCode = 1
}
