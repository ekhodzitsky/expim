import { strict as assert } from 'node:assert'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'

import { API, STATUS } from '@expim/contract/constants'

import {
  browserCli,
  benchPrefix,
  browserScript,
  browserSessionPrefix,
  navigationTime,
  rowCount,
  browserTimeoutMs,
  startupTimeoutMs,
  rowSelector,
  readySelector,
  serverEntry,
  trials,
} from './constants.ts'

function observe(selector: string) {
  const observer = new MutationObserver(() => {
    if (!document.querySelector(selector)) return
    observer.disconnect()
    requestAnimationFrame(() => {
      document.documentElement.dataset.readyMs = String(performance.now())
    })
  })
  observer.observe(document, { subtree: true, childList: true })
}

function browser(...args: string[]) {
  return execFileSync(browserCli, ['--session', `${browserSessionPrefix}${process.pid}`, ...args], {
    encoding: 'utf8',
    timeout: browserTimeoutMs,
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
}

function navigation(url: string, expectedRows: number) {
  browser('open', url)
  browser('wait', readySelector)
  const ms = Number(browser('eval', navigationTime))
  assert(Number.isFinite(ms) && ms > 0)
  assert.equal(Number(browser('eval', rowCount)), expectedRows)
  return ms
}

function render(url: string, path: string, rows: number) {
  const script = join(path, browserScript)
  writeFileSync(script, `(${observe.toString()})(${JSON.stringify(rowSelector)})`)
  try {
    browser('--init-script', script, 'open', 'about:blank')
    const version = browser('eval', 'navigator.userAgent')
    const warm = navigation(url, rows)
    const times = Array.from({ length: trials }, () => navigation(url, rows))
    return { version, warm, times, rows }
  } finally {
    browser('close')
  }
}

export async function screen(databaseUrl: string, bytes: number, rows: number) {
  const server = spawn(process.execPath, [serverEntry], {
    env: { ...process.env, PORT: '0', DATABASE_URL: databaseUrl },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  try {
    const output: unknown[] = await once(server.stdout, 'data', {
      signal: AbortSignal.timeout(startupTimeoutMs),
    })
    const url = String(output[0]).trim()
    assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/)
    const response = await fetch(new URL(API.report, url))
    assert.equal(response.status, STATUS.ok)
    assert.equal((await response.arrayBuffer()).byteLength, bytes)
    const dir = mkdtempSync(join(tmpdir(), benchPrefix))
    try {
      return render(url, dir, rows)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  } finally {
    server.kill()
  }
}
