// One process per dataset so peak RSS is independent across workloads.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { cpus, totalmem } from 'node:os'

import type { Fixture } from './bench/types.ts'
import { screen } from './bench/browser.ts'
import {
  seed,
  scenario,
  trials,
  hashAlgorithm,
  fingerprintDirectories,
  benchEntry,
  digestEncoding,
  noUiFlag,
} from './bench/constants.ts'
import { prepare, readSample, temporary } from './bench/dataset.ts'
import { backup } from './bench/queries.ts'
import { measure, validation, explain, writeOne, timed } from './bench/stages.ts'

function fingerprint() {
  const hash = createHash(hashAlgorithm)
  for (const dir of fingerprintDirectories) {
    // --no-ui may run without a browser bundle; the missing directory contributes no files.
    if (!existsSync(dir)) continue
    const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) =>
      entry.isFile(),
    )
    for (const file of files.map((f) => `${f.parentPath}/${f.name}`).sort()) {
      hash.update(file).update(readFileSync(file))
    }
  }
  return hash.update(readFileSync(benchEntry)).digest(digestEncoding)
}

const sample = readSample()
const metadata = {
  fingerprint: fingerprint(),
  cpu: cpus()[0]?.model,
  ram: totalmem(),
  node: process.version,
  seed,
  ...sample,
}

async function trial(fixture: Fixture) {
  const all = await measure(fixture, sample, scenario.all)
  const last = await measure(fixture, sample, scenario.last)
  const validate1000 = validation()
  const append = await writeOne(fixture, sample, scenario.sell)
  const past = await writeOne(fixture, sample, scenario.buy)
  return { all, last, validate1000, append, past }
}

async function run(fixture: Fixture) {
  const setup = await timed(() => prepare(fixture, sample))
  await fixture.client.query(backup)
  const plans = await explain(fixture.client)
  const warm = await trial(fixture)
  const times = []
  for (let i = 0; i < trials; i++) times.push(await trial(fixture))
  await fixture.db.verify()
  const peakKiB = process.resourceUsage().maxRSS
  const ui = process.argv.includes(noUiFlag)
    ? null
    : await screen(fixture.db.url, warm.all.bytes, sample.products)
  return { metadata, setup, plans, warm, times, peakKiB, ui }
}

console.log(JSON.stringify(await temporary(run)))
