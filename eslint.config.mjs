import js from '@eslint/js'
import stylistic from '@stylistic/eslint-plugin'
import { defineConfig, globalIgnores } from 'eslint/config'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default defineConfig(
    globalIgnores([
        'dist/',
        'tmp/',
        '.cache/'
    ]),
    js.configs.recommended,
    {
        files: ['checks/*.ts'],
        extends: [tseslint.configs.strict]
    },
    {
        files: ['src/**/*.ts'],
        extends: [tseslint.configs.strictTypeChecked],
        languageOptions: {
            parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname }
        },
        rules: {
            '@typescript-eslint/consistent-type-imports': 'error',
            // Coordinates and timestamps are numeric parts of the URL and storage formats.
            '@typescript-eslint/restrict-template-expressions': ['error', {
                allowNumber: true,
                allowAny: false,
                allowBoolean: false,
                allowNullish: false,
                allowRegExp: false,
                allowNever: false
            }]
        }
    },
    {
        files: ['src/map-track-pos.ts'],
        rules: {
            '@typescript-eslint/no-this-alias': ['error', { allowedNames: ['map', 'viewport'] }],
            '@typescript-eslint/restrict-plus-operands': ['error', {
                allowNumberAndString: true,
                allowAny: false,
                allowBoolean: false,
                allowNullish: false,
                allowRegExp: false
            }]
        }
    },
    {
        files: ['src/react.ts', 'checks/react.js'],
        extends: [reactHooks.configs.flat.recommended],
        rules: { 'react-hooks/exhaustive-deps': 'error' }
    },
    {
        files: ['scripts/**/*.js', 'checks/**/*.js', 'test/**/*.{js,cjs}', 'eslint.config.mjs'],
        languageOptions: { globals: globals.node }
    },
    {
        files: ['demo/**/*.js'],
        languageOptions: {
            ecmaVersion: 2020,
            sourceType: 'script',
            globals: {
                ...globals.browser,
                L: 'readonly',
                mapboxgl: 'readonly',
                MapTrackPos: 'readonly'
            }
        }
    },
    {
        plugins: { '@stylistic': stylistic },
        rules: {
            'curly': ['error', 'all'],
            'eqeqeq': ['error', 'always'],
            'no-var': 'error',
            'prefer-const': 'error',
            'no-unexpected-multiline': 'error',
            'no-restricted-syntax': ['error', {
                selector: 'UpdateExpression[prefix=false]',
                message: 'Use prefix updates such as ++i. Preserve the old value separately if needed.'
            }],
            '@stylistic/indent': ['error', 4, { SwitchCase: 1 }],
            '@stylistic/quotes': ['error', 'single', { avoidEscape: true }],
            '@stylistic/semi': ['error', 'never'],
            '@stylistic/no-extra-semi': 'error',
            '@stylistic/max-statements-per-line': ['error', { max: 1 }],
            '@stylistic/member-delimiter-style': ['error', {
                multiline: { delimiter: 'none' },
                singleline: { delimiter: 'comma', requireLast: false }
            }]
        }
    }
)
