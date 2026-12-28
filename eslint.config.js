// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const boundaries = require('eslint-plugin-boundaries');

// Architecture layers (see _bmad-output/planning-artifacts/architecture).
// Who may import whom:
//   app     -> feature, ui, data, domain, i18n
//   feature -> ui, data, domain, i18n (never another feature)
//   ui      -> domain, i18n
//   data    -> domain
//   domain  -> nothing from the project
//   i18n    -> nothing from the project
const elements = [
  { type: 'app', pattern: 'app' },
  { type: 'feature', pattern: 'src/features/*', capture: ['featureName'] },
  { type: 'ui', pattern: 'src/ui' },
  { type: 'data', pattern: 'src/data' },
  { type: 'domain', pattern: 'src/domain' },
  { type: 'i18n', pattern: 'src/i18n' },
];

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', '.expo/*', 'ios/*', 'android/*', 'node_modules/*', '_bmad/*', '.claude/*'],
  },
  {
    files: ['app/**/*.{js,jsx,ts,tsx}', 'src/**/*.{js,jsx,ts,tsx}'],
    plugins: { boundaries },
    settings: {
      'import/resolver': {
        typescript: { alwaysTryTypes: true, project: './tsconfig.json' },
        node: true,
      },
      'boundaries/elements': elements,
    },
    rules: {
      // Every project file under app/ and src/ must belong to a known layer, and so must its imports.
      'boundaries/no-unknown-files': 'error',
      'boundaries/no-unknown-dependencies': 'error',
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          policies: [
            {
              from: { element: { type: 'app' } },
              allow: {
                to: { element: { types: ['app', 'feature', 'ui', 'data', 'domain', 'i18n'] } },
              },
            },
            {
              from: { element: { type: 'feature' } },
              allow: {
                to: {
                  element: {
                    type: 'feature',
                    captured: { featureName: '{{ from.element.captured.featureName }}' },
                  },
                },
              },
            },
            {
              from: { element: { type: 'feature' } },
              allow: { to: { element: { types: ['ui', 'data', 'domain', 'i18n'] } } },
            },
            {
              from: { element: { type: 'ui' } },
              allow: { to: { element: { types: ['ui', 'domain', 'i18n'] } } },
            },
            {
              from: { element: { type: 'data' } },
              allow: { to: { element: { types: ['data', 'domain'] } } },
            },
            { from: { element: { type: 'domain' } }, allow: { to: { element: { type: 'domain' } } } },
            { from: { element: { type: 'i18n' } }, allow: { to: { element: { type: 'i18n' } } } },
          ],
        },
      ],
    },
  },
  {
    // Only src/data talks to Supabase and the Google SDK.
    files: ['app/**/*.{js,jsx,ts,tsx}', 'src/features/**/*.{js,jsx,ts,tsx}', 'src/ui/**/*.{js,jsx,ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^(@supabase|@react-native-google-signin)(/.*)?$',
              message: 'Supabase y Google Sign-In solo se usan desde src/data.',
            },
          ],
        },
      ],
    },
  },
  {
    // Edge Functions run on Deno: outside the app layers, with npm:/jsr: specifiers that Node's
    // resolver does not know. They are type-checked by `npm run test:functions`.
    files: ['supabase/functions/**/*.ts'],
    rules: {
      'import/no-unresolved': ['error', { ignore: ['^npm:', '^jsr:', '^node:'] }],
    },
  },
  {
    files: ['src/domain/**/*.{js,jsx,ts,tsx}'],
    rules: {
      '@typescript-eslint/no-require-imports': 'error',
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^(react|react-native|react-dom|expo|@expo|@supabase)(/.*)?$',
              message: 'src/domain debe ser TypeScript puro: sin React, Expo ni Supabase.',
            },
            {
              regex: '^(react-|expo-|@react-native)',
              message: 'src/domain debe ser TypeScript puro: sin React, Expo ni Supabase.',
            },
          ],
        },
      ],
    },
  },
]);
