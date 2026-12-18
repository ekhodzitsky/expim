import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const skipped = new Set(['node_modules', 'dist', 'backups', '.env'])

function run(command: string, args: readonly string[], cwd: string): void {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`${command} exited with status ${result.status}`)
}

function copyApp(name: string, destination: string, tarball: string): void {
  cpSync(join(root, 'apps', name), destination, {
    recursive: true,
    filter: (source: string): boolean => {
      const file = basename(source)
      return !skipped.has(file) && !file.startsWith('.env')
    },
  })
  run('npm', ['pkg', 'set', `dependencies.@expim/contract=file:${tarball}`], destination)
}

function extract(name: string, workdir: string, tarball: string): void {
  const destination = join(workdir, name)
  copyApp(name, destination, tarball)
  // A standalone app uses npm's default peer resolution, not the monorepo's strict mode.
  run('npm', ['install', '--no-strict-peer-deps', '--no-audit', '--no-fund'], destination)
  run('npm', ['run', 'check'], destination)
}

function main(): void {
  const workdir = mkdtempSync(join(tmpdir(), 'expim-extract-'))
  // Never write into the machine-wide npm cache; some environments keep it read-only.
  process.env.NPM_CONFIG_CACHE = join(workdir, 'npm-cache')
  try {
    run('npm', ['run', 'build'], join(root, 'packages/contract'))
    const tarball = join(
      workdir,
      execFileSync(
        'npm',
        ['pack', '--ignore-scripts', '--pack-destination', workdir, './packages/contract'],
        {
          cwd: root,
          encoding: 'utf8',
        },
      ).trim(),
    )
    extract('web', workdir, tarball)
    extract('api', workdir, tarball)
    run(
      process.execPath,
      ['--input-type=module', '-e', "await import('./src/server/app.ts')"],
      join(workdir, 'api'),
    )
    run('npm', ['run', 'build'], join(workdir, 'web'))
  } finally {
    rmSync(workdir, { recursive: true, force: true })
  }
}

main()
