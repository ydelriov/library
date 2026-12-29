/**
 * @jest-environment node
 */
/// <reference types="node" />
import fs from 'node:fs';
import path from 'node:path';

import { ESLint } from 'eslint';

// Guards the layer rules in eslint.config.js: if a config change disables them,
// these imports would stop failing and this test turns red.
const root = path.resolve(__dirname, '..');
// Pass the config object directly: ESLint's own config loader uses a dynamic import
// that Jest's VM cannot run without --experimental-vm-modules.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const config = require('../eslint.config.js');
const eslint = new ESLint({ cwd: root, overrideConfigFile: true, overrideConfig: config });

async function ruleIds(code: string, file: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: path.join(root, file) });
  return result.messages.filter((m) => m.severity === 2).map((m) => m.ruleId ?? 'fatal');
}

jest.setTimeout(60_000);

// Imports are only classified when they resolve to a real file, so a throwaway
// feature is written for the duration of the suite (ignored by git).
const FIXTURE = 'zz-lint-fixture';
const fixtureDir = path.join(root, 'src/features', FIXTURE);
const fixtureImport = `import { a } from '@/features/${FIXTURE}/a';\nexport const x = a;\n`;

beforeAll(() => {
  fs.mkdirSync(fixtureDir, { recursive: true });
  fs.writeFileSync(path.join(fixtureDir, 'a.ts'), 'export const a = 1;\n');
});

afterAll(() => {
  fs.rmSync(fixtureDir, { recursive: true, force: true });
});

describe('layer boundaries lint', () => {
  it('fails when a feature imports another feature', async () => {
    const ids = await ruleIds(
      fixtureImport,
      'src/features/loans/x.ts',
    );
    expect(ids).toContain('boundaries/dependencies');
  });

  it('fails when src/domain imports react', async () => {
    const ids = await ruleIds(
      "import { useState } from 'react';\nexport const x = useState;\n",
      'src/domain/x.ts',
    );
    expect(ids).toContain('no-restricted-imports');
  });

  it('fails when src/domain imports expo-constants', async () => {
    const ids = await ruleIds(
      "import Constants from 'expo-constants';\nexport const x = Constants;\n",
      'src/domain/x.ts',
    );
    expect(ids).toContain('no-restricted-imports');
  });

  it('fails when a feature imports @supabase/supabase-js', async () => {
    const ids = await ruleIds(
      "import { createClient } from '@supabase/supabase-js';\nexport const x = createClient;\n",
      'src/features/loans/x.ts',
    );
    expect(ids).toContain('no-restricted-imports');
  });

  it('fails when app/ imports the Google Sign-In SDK', async () => {
    const ids = await ruleIds(
      "import { GoogleSignin } from '@react-native-google-signin/google-signin';\nexport const x = GoogleSignin;\n",
      'app/x.tsx',
    );
    expect(ids).toContain('no-restricted-imports');
  });

  it('allows src/data to import @supabase/supabase-js', async () => {
    const ids = await ruleIds(
      "import { createClient } from '@supabase/supabase-js';\nexport const x = createClient;\n",
      'src/data/x.ts',
    );
    expect(ids).not.toContain('no-restricted-imports');
  });

  it('fails when src/ui imports a feature', async () => {
    const ids = await ruleIds(
      fixtureImport,
      'src/ui/x.ts',
    );
    expect(ids).toContain('boundaries/dependencies');
  });

  it('allows app/ to import a feature', async () => {
    const ids = await ruleIds(
      fixtureImport,
      'app/x.tsx',
    );
    expect(ids.filter((id) => id.startsWith('boundaries/'))).toEqual([]);
  });
});
