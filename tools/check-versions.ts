import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { isRecord } from '@expim/contract/decode'

function recordOf(file: string): Record<string, unknown> {
  const value: unknown = JSON.parse(readFileSync(file, 'utf8'))
  if (!isRecord(value)) throw new Error(`Expected an object in ${file}`)
  return value
}

function versionOf(file: string): string {
  const version = recordOf(file).version
  if (typeof version !== 'string') throw new Error(`Missing version in ${file}`)
  return version
}

function pinOf(file: string, expected: string): void {
  const dependencies = recordOf(file).dependencies
  if (!isRecord(dependencies)) throw new Error(`Missing dependencies in ${file}`)
  assert.equal(dependencies['@expim/contract'], expected, file)
}

function lockEntry(packages: Record<string, unknown>, key: string): Record<string, unknown> {
  const entry = packages[key]
  if (!isRecord(entry)) throw new Error(`Missing lock entry ${key}`)
  return entry
}

function checkLockVersion(packages: Record<string, unknown>, key: string, expected: string): void {
  assert.equal(lockEntry(packages, key).version, expected, key)
}

function checkLockPin(packages: Record<string, unknown>, key: string, expected: string): void {
  const entry = lockEntry(packages, key)
  const dependencies = entry.dependencies
  if (!isRecord(dependencies)) throw new Error(`Missing dependencies in lock entry ${key}`)
  assert.equal(dependencies['@expim/contract'], expected, key)
}

// Keep every workspace package on the same version, including the packaged contract.
const version = versionOf('package.json')
const lock = recordOf('package-lock.json')
const packages = lock.packages
if (!isRecord(packages)) throw new Error('Missing packages in package-lock.json')

assert.equal(lock.version, version)
checkLockVersion(packages, '', version)
checkLockVersion(packages, 'apps/api', version)
checkLockVersion(packages, 'apps/web', version)
checkLockVersion(packages, 'packages/contract', version)

assert.equal(versionOf('apps/api/package.json'), version)
assert.equal(versionOf('apps/web/package.json'), version)
assert.equal(versionOf('packages/contract/package.json'), version)

pinOf('package.json', version)
pinOf('apps/api/package.json', version)
pinOf('apps/web/package.json', version)
checkLockPin(packages, '', version)
checkLockPin(packages, 'apps/api', version)
checkLockPin(packages, 'apps/web', version)
