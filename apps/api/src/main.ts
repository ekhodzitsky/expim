import { Database } from './postgres/database.ts'
import { MESSAGE } from './postgres/constants.ts'
import { createApp } from './server/app.ts'
import { failure, failureReason } from './server/diagnostic.ts'
import type { HttpApp } from './server/http-app.ts'
import { parsePort } from './server/port.ts'
import { ServerShutdown } from './server/server-shutdown.ts'
import { FAILURE_REASON, HOST, MESSAGE as HTTP_MESSAGE, STAGE } from './server/server-constants.ts'
import type { StartupStage } from './server/server-types.ts'

async function start(url: string) {
  let stage: StartupStage = STAGE.configuration
  let db: Database | undefined
  let app: HttpApp | undefined
  const shutdown = new ServerShutdown(async () => {
    try {
      await app?.close()
    } finally {
      await db?.close()
    }
  })
  try {
    const port = parsePort(process.env.PORT)
    stage = STAGE.storage
    db = new Database(url)
    await db.initialize()
    stage = STAGE.app
    app = await createApp(db)
    stage = STAGE.listen
    await app.listen(port, HOST)
    console.log(await app.getUrl())
    shutdown.listen()
  } catch (error) {
    const reason = failureReason(error)
    failure(stage, reason)
    if (reason === FAILURE_REASON.invalidPort) console.error(HTTP_MESSAGE.port)
    process.exitCode = 1
    await shutdown.close()
  }
}

const url = process.env.DATABASE_URL
if (url) await start(url)
else {
  console.error(MESSAGE.connection)
  process.exitCode = 1
}
