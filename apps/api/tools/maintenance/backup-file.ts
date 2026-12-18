import { randomUUID } from 'node:crypto'
import { closeSync, fsyncSync, linkSync, mkdirSync, openSync, unlinkSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

import type { BackupSnapshot, PublishedBackup } from '../../src/postgres/types.ts'
import { ARCHIVE_TIMEOUT, DIRECTORY, DIR_MODE, DUMP_ERROR, FILE_MODE } from '../db-constants.ts'

import type { Archive } from './archive.ts'

function syncDirectory(path: string) {
  const fd = openSync(path, 'r')
  try {
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
}

function failBackup(error: unknown): never {
  if (error instanceof Error && error.message === ARCHIVE_TIMEOUT) throw error
  throw new Error(DUMP_ERROR, { cause: error })
}

export class BackupFile {
  readonly path = resolve(DIRECTORY, `expim-${Date.now()}-${randomUUID()}.dump`)
  private readonly partial = `${this.path}.partial`
  private readonly archive: Archive
  private created = false
  private saved = false
  private id?: string

  constructor(archive: Archive) {
    this.archive = archive
  }

  get published() {
    return this.saved
  }

  capture(snapshot: BackupSnapshot) {
    try {
      mkdirSync(DIRECTORY, { recursive: true, mode: DIR_MODE })
      const fd = openSync(this.partial, 'wx', FILE_MODE)
      this.created = true
      try {
        this.archive.dump(fd, snapshot.token)
        fsyncSync(fd)
      } finally {
        closeSync(fd)
      }
      this.id = snapshot.id
    } catch (error) {
      failBackup(error)
    }
  }

  publish() {
    try {
      if (!this.id) throw new Error(DUMP_ERROR)
      this.archive.check(this.partial, this.id)
      // Publish only verified files, without replacing an earlier backup.
      const directory = dirname(this.path)
      syncDirectory(dirname(directory))
      linkSync(this.partial, this.path)
      try {
        syncDirectory(directory)
      } catch (error) {
        unlinkSync(this.path)
        throw error
      }
      this.saved = true
    } catch (error) {
      failBackup(error)
    }
  }

  save(snapshot: BackupSnapshot): PublishedBackup {
    this.capture(snapshot)
    this.publish()
    return { snapshot, path: this.path }
  }

  [Symbol.dispose]() {
    if (this.created) unlinkSync(this.partial)
  }
}
