import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/node_modules/', '**/.next/', 'statement-to-tally/', '**/next-env.d.ts', '.local-files/'] },
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    // Browser code must never reach server-only packages.
    files: [
      'apps/{website,app,admin}/**/*.{ts,tsx}',
      'packages/{accounting,ui,design-tokens,contracts}/**/*.{ts,tsx}',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            '@accountskit/database',
            '@accountskit/platform-core',
            '@accountskit/jobs',
            '@accountskit/files',
            '@accountskit/api',
            '@accountskit/worker',
            'pg',
          ],
        },
      ],
    },
  },
  {
    files: ['packages/**/*.{ts,tsx}'],
    ignores: ['packages/{ui,design-tokens,contracts}/**'],
    rules: { 'no-restricted-imports': ['error', { patterns: ['**/apps/**', '@accountskit/*/src/*'] }] },
  },
  { files: ['tests/**/*.ts'], rules: { '@typescript-eslint/no-explicit-any': 'off' } },
);
