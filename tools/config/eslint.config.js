import { fileURLToPath, URL } from 'node:url'
import js from '@eslint/js'
import { neostandard } from 'neostandard'
import { typeLayout } from '../lint/type-layout.js'
import { importLayout } from '../lint/import-layout.js'
import { imports } from '../lint/imports.js'
import { results } from '../lint/results.js'
import { fileNames } from '../lint/file-names.js'
import { constants, comparisonConstants } from '../lint/constants.js'
import { stringConcat } from '../string-concat.js'
import { defineConfig } from 'eslint/config'
import ts from 'typescript-eslint'
const root = fileURLToPath(new URL('../..', import.meta.url))
const count = { skipBlankLines: true, skipComments: true }
const sources = [
  'apps/*/src/**/*.ts',
  'apps/*/tools/**/*.ts',
  'packages/*/src/**/*.ts',
  'tools/**/*.ts',
]
const typed = ['{apps,packages,tests,tools}/**/*.ts']

const noDoWhile = {
  selector: 'DoWhileStatement',
  message: 'Условие завершения цикла должно быть видно до входа в цикл.',
}
const noHashPrivate = {
  selector: 'PrivateIdentifier',
  message: 'Используйте модификатор private для закрытых членов класса TypeScript.',
}
const typeLocation = {
  selector: 'TSTypeAliasDeclaration, TSInterfaceDeclaration',
  message: 'Вынесите тип в файл типов своего модуля.',
}

const config = defineConfig(
  {
    files: ['apps/api/**/*.ts'],
    extends: [neostandard({ ts: true, noStyle: true })],
    rules: { 'no-void': ['error', { allowAsStatement: true }] },
  },
  {
    files: ['**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'],
    rules: { 'no-restricted-syntax': ['error', noDoWhile, noHashPrivate] },
  },
  {
    ignores: ['**/{dist,test-results,playwright-report,backups}/**', '.agents/**'],
  },
  {
    files: typed,
    ignores: ['**/{types,*-types}.ts'],
    rules: {
      'no-restricted-syntax': ['error', noDoWhile, noHashPrivate, typeLocation],
    },
  },
  {
    files: ['apps/api/**/*.ts', 'packages/contract/**/*.ts', 'tools/**/*.{js,ts}'],
    rules: { 'max-classes-per-file': ['error', 1] },
  },
  {
    files: [
      'apps/api/{src,tools}/**/*.{tsx,mts,cts}',
      'packages/contract/src/**/*.{tsx,mts,cts}',
      'tools/**/*.{tsx,mts,cts}',
    ],
    languageOptions: { parser: ts.parser },
    rules: {
      'no-restricted-syntax': [
        'error',
        { selector: 'Program', message: 'Используйте расширение .ts для файлов бэкенда.' },
      ],
    },
  },
  js.configs.recommended,
  {
    files: typed,
    plugins: {
      expim: {
        rules: {
          'no-string-concat': stringConcat,
          imports,
          results,
          constants,
          comparisonConstants,
          typeLayout,
          importLayout,
          fileNames,
        },
      },
    },
    languageOptions: {
      parserOptions: {
        disallowAutomaticSingleRunInference: true, // CI=true must not change type-aware rules
        project: [
          `${root}/tools/config/tsconfig.json`,
          `${root}/apps/api/tsconfig.json`,
          `${root}/apps/web/tsconfig.json`,
          `${root}/packages/contract/tsconfig.json`,
        ],
        tsconfigRootDir: root,
      },
    },
    rules: {
      'expim/no-string-concat': 'error',
      'expim/imports': 'error',
      '@typescript-eslint/consistent-type-assertions': ['error', { assertionStyle: 'never' }],
      '@typescript-eslint/no-floating-promises': [
        'error',
        { allowForKnownSafeCalls: [{ from: 'package', package: '@types/node', name: 'test' }] },
      ],
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/no-unsafe-assignment': 'error',
      '@typescript-eslint/no-unsafe-member-access': 'error',
      '@typescript-eslint/no-unsafe-return': 'error',
      '@typescript-eslint/no-unsafe-call': 'error',
      '@typescript-eslint/no-unsafe-argument': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
    },
  },
  {
    files: ['apps/**/*.mjs'],
    plugins: { expim: { rules: { imports } } },
    rules: { 'expim/imports': 'error' },
  },
  {
    files: sources,
    rules: { 'expim/results': 'error' },
  },
  {
    files: [
      'apps/api/src/**/{types,*-types}.ts',
      'packages/contract/src/**/{types,*-types}.ts',
      'tools/**/{types,*-types}.ts',
    ],
    rules: { 'expim/typeLayout': 'error' },
  },
  {
    files: ['apps/api/src/**/*.ts', 'packages/contract/src/**/*.ts'],
    rules: { 'expim/importLayout': 'error' },
  },
  {
    files: ['apps/api/src/**/*.ts', 'packages/contract/src/**/*.ts'],
    rules: { 'expim/fileNames': 'error' },
  },
  ts.configs.recommended,
  {
    files: sources,
    ignores: ['**/{types,*-types}.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        noDoWhile,
        noHashPrivate,
        typeLocation,
        {
          selector: `BinaryExpression[operator=/^(===|!==)$/]:not([left.operator="typeof"]) > Literal[value=/^.+$/][raw=/^["']/]`,
          message: 'Вынесите строку сравнения в файл констант своего модуля.',
        },
      ],
    },
  },
  {
    files: sources,
    ignores: ['**/{constants,*-constants,queries,*-queries,types,*-types}.ts'],
    rules: {
      'expim/constants': 'error',
      'no-magic-numbers': ['error', { ignore: [0, 1, -1, '0n', '1n'], detectObjects: true }],
    },
  },
  {
    files: [
      'apps/api/src/**/{constants,*-constants}.ts',
      'apps/api/tools/**/{constants,*-constants}.ts',
      'packages/contract/src/**/{constants,*-constants}.ts',
      'tools/**/{constants,*-constants}.ts',
    ],
    rules: { 'expim/comparisonConstants': 'error' },
  },
  {
    files: ['**/*.{ts,js}'],
    rules: {
      'prefer-template': 'error',
      'no-useless-concat': 'error',
      'no-duplicate-imports': ['error', { allowSeparateTypeImports: true }],
      eqeqeq: 'error',
      'no-throw-literal': 'error',
      'no-var': 'error',
      'prefer-const': 'error',
      'max-lines': ['error', 200],
      'max-lines-per-function': ['error', { ...count, max: 40 }],
      'max-params': ['error', 3],
      'max-depth': ['error', 3],
      complexity: ['error', 10],
      '@typescript-eslint/no-non-null-assertion': 'error',
    },
  },
)

export default config.map((entry) => ({ ...entry, basePath: root }))
