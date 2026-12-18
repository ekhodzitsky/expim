import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { createApp } from '../../src/server/app.ts'
import { fixture } from '../postgres/fixture.ts'

test('API stays available without a web build', async (t) => {
  const db = await fixture(t)
  const missing = join(tmpdir(), `expim-missing-${randomUUID()}`)
  const app = await createApp(db, { root: missing })
  t.after(() => app.close())
  await app.listen(0, '127.0.0.1')
  const url = await app.getUrl()
  const report = await fetch(`${url}/api/report`)
  assert.equal(report.status, 200)
  const page = await fetch(url)
  assert.equal(page.status, 404)
})
