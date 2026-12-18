import console from 'node:console'
import { ESLint } from 'eslint'
import assert from 'node:assert/strict'
import { auditCases } from './lint/audit-cases.js'

const lint = new ESLint({ overrideConfigFile: 'tools/config/eslint.config.js' })

async function checkRule(rule, sample, expected) {
  for (const filePath of ['packages/contract/src/money.ts', 'apps/web/src/main.ts']) {
    const [result] = await lint.lintText(sample, { filePath })
    assert.equal(result.fatalErrorCount, 0, JSON.stringify(result.messages))
    assert.equal(
      result.messages.some((m) => m.ruleId === rule),
      expected,
      `${rule} ${filePath} ${sample}`,
    )
  }
}
const cases = {
  'max-lines': (n) => 'void 1;\n'.repeat(200 + n),
  'max-lines-per-function': (n) => `function check(){\n${'void 1;\n'.repeat(38 + n)}}`,
  'max-params': (n) => `function check(a,b,c${n ? ',d' : ''}){}`,
  'max-depth': (n) => `${'if(true){'.repeat(3 + n)}void 1;${'}'.repeat(3 + n)}`,
  complexity: (n) => `function check(){${'if(true) void 1;'.repeat(9 + n)}}`,
}

for (const [rule, sample] of Object.entries(cases)) {
  for (const n of [0, 1]) {
    await checkRule(rule, sample(n), !!n)
  }
}
console.log('20 lint boundary cases passed')

const violations = [
  ['no-restricted-syntax', 'do {} while (false)'],
  ['prefer-template', "function query(bySale: string) { return '(' + bySale + ')' }"],
  ['no-magic-numbers', 'function limit(n: number) { return n > 42 }'],
  ['no-restricted-syntax', 'type Draft = { id: string }'],
  ['expim/constants', 'const retry = "retry"'],
  ['no-restricted-syntax', 'function sale(s: string) { return s === "sale" }'],
]
for (const [rule, sample] of violations) {
  await checkRule(rule, sample, true)
}
await checkRule('no-restricted-syntax', 'while (false) break', false)
console.log('14 syntax and placement cases passed')

await checkRule('no-restricted-syntax', 'class Example { #value = 1 }', true)
await checkRule('no-restricted-syntax', 'class Example { #method() {} }', true)
await checkRule('no-restricted-syntax', 'class Example { private readonly value = 1 }', false)
const [jsPrivate] = await lint.lintText('class Example { #value = 1 }', {
  filePath: 'tools/config/eslint.config.js',
})
assert.equal(jsPrivate.fatalErrorCount, 0)
assert(jsPrivate.messages.some((m) => m.ruleId === 'no-restricted-syntax'))
console.log('Private class member checks passed')

const negative = [
  ['expim/constants', 'function state(){return {mode:"abc"}}'],
  ['expim/constants', 'const state = () => ({mode:"abc"})'],
  ['expim/constants', 'const map = Object.freeze({ key: "retry" })'],
  ['expim/constants', 'const spread = { ...{key: "retry"} }'],
  ['expim/constants', 'const key = "retry" as const'],
  ['expim/constants', 'const config = { nested: { timer: 250 } } as const'],
  ['expim/constants', 'const status = "sale" satisfies string'],
  ['expim/constants', 'const list = [`raw`] as const satisfies readonly string[]'],
  ['expim/constants', 'const settings = { key: "retry" } satisfies Record<string, string>'],
  [
    '@typescript-eslint/consistent-type-assertions',
    'function unsafe(value: unknown) { return value as string }',
  ],
  ['expim/no-string-concat', 'function join(a: string, b: string) { return a + b }'],
  ['@typescript-eslint/no-floating-promises', 'Promise.resolve()'],
  ['@typescript-eslint/no-unsafe-assignment', 'const raw = JSON.parse(input)'],
  ['expim/imports', 'import "../postgres/write/command-writer.ts"'],
  ['expim/imports', 'export * from "../postgres/schema.ts"'],
  ['expim/imports', 'void import("../server/main.ts")'],
  ['expim/imports', 'import type { Work } from "../postgres/types.ts"'],
  ['expim/imports', 'function check(x: import("../postgres/types.ts").Work<void>) {}'],
]
for (const [rule, sample] of negative) await checkRule(rule, sample, true)

const outcome = 'declare function save(): { ok: true } | { ok: false, error: string };'
await checkRule('expim/results', `${outcome} save()`, true)
await checkRule(
  'expim/results',
  `${outcome} async function run(){ await Promise.resolve(save()) }`,
  true,
)
await checkRule('expim/results', `${outcome} void save()`, true)
await checkRule('expim/results', `${outcome} if (!save().ok) throw new Error()`, false)
await checkRule(
  'expim/constants',
  'function data(id: string) { const state = { id }; return state }',
  false,
)
await checkRule('expim/imports', 'import "./types.ts"', false)
await checkRule('expim/imports', 'import "@expim/contract/constants"', false)
await checkRule('expim/imports', 'import "../../apps/web/src/main.ts"', true)
for (const filePath of [
  'apps/api/src/domain/fifo.ts',
  'apps/api/src/report/types.ts',
  'apps/api/src/server/ledger-routes.ts',
]) {
  for (const target of ['../postgres/database.ts', 'drizzle-orm', 'pg']) {
    const [result] = await lint.lintText(`import "${target}"`, { filePath })
    assert(
      result.messages.some((m) => m.ruleId === 'expim/imports'),
      filePath,
    )
  }
}
const [persistence] = await lint.lintText('import "../server/ledger-routes.ts"', {
  filePath: 'apps/api/src/postgres/database.ts',
})
assert(persistence.messages.some((m) => m.ruleId === 'expim/imports'))
const [write] = await lint.lintText(
  `import type { Ledger } from './server/server-types.ts'
   function run(ledger: Ledger, args: Parameters<Ledger['record']>) {
     const save = ledger.record.bind(ledger)
     save(...args)
   }`,
  { filePath: 'apps/api/src/main.ts' },
)
assert(write.messages.some((m) => m.ruleId === 'expim/results'))
console.log('Typed lint, module boundaries and result checks passed')

for (const [sample, expected] of [
  ['class Ledger {}', false],
  ['class Ledger {} class Store {}', true],
  ['class Ledger {} const Store = class {}', true],
]) {
  const [result] = await lint.lintText(sample, { filePath: 'apps/api/src/server/app.ts' })
  assert.equal(result.fatalErrorCount, 0)
  assert.equal(
    result.messages.some((m) => m.ruleId === 'max-classes-per-file'),
    expected,
    sample,
  )
}
console.log('Backend class placement cases passed')

for (const [source, expected] of [
  ["import { Hono } from 'hono'\nimport type { Ledger } from './server-types.ts'", true],
  ["import type { Ledger } from './server-types.ts'\n\nimport { Hono } from 'hono'", true],
  ["import { Hono } from 'hono'\n\nimport type { Ledger } from './server-types.ts'", false],
]) {
  const [result] = await lint.lintText(source, { filePath: 'apps/api/src/server/ledger-routes.ts' })
  assert.equal(result.fatalErrorCount, 0)
  assert.equal(
    result.messages.some((message) => message.ruleId === 'expim/importLayout'),
    expected,
  )
}

for (const [rule, filePath, sample, expected] of auditCases) {
  const [result] = await lint.lintText(sample, { filePath })
  assert.equal(result.fatalErrorCount, 0, JSON.stringify(result.messages))
  assert.equal(
    result.messages.some((m) => m.ruleId === rule),
    expected,
    `${rule}: ${sample}`,
  )
}
console.log('ESLint audit regression cases passed')
