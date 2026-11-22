import antfu from '@antfu/eslint-config';

import {
  BASE_ESLINT_OPTIONS,
  CLI_IMPORT_CLOSURE,
  KATA_IMPORT_ALIASES,
  KATA_PLAYWRIGHT,
  KATA_RULES,
  KATA_SHAPE,
} from './eslint.config.base.js';

// Shared options, ignores and rules live in eslint.config.base.js (synced by
// `bun run up`). This file only adds what is specific to this project.

// KATA rules report before they block. eslint.config.base.js ships them at
// `error`; this project runs them at `warn` until its existing tests are clean
// (36 violations at the time of the sync: `.first()`/`.nth()` in components,
// `page` destructured in one spec, faker outside DataFactory). Flip this to the
// base level once `bunx eslint tests` reports zero.
const reportOnly = block => ({
  ...block,
  rules: Object.fromEntries(
    Object.entries(block.rules).map(([rule, setting]) => [
      rule,
      setting === 'off' ? 'off' : Array.isArray(setting) ? ['warn', ...setting.slice(1)] : 'warn',
    ]),
  ),
});

export default antfu(
  {
    ...BASE_ESLINT_OPTIONS,

    ignores: [
      ...BASE_ESLINT_OPTIONS.ignores,
      'playwright-demo',
      // Legacy skill location, kept ignored in case a pre-migration copy remains
      '.claude/skills/**',
      // Pre-migration backup snapshot the boilerplate updater writes before an
      // in-place harness migration — a frozen copy of old source, not live code.
      '.template/pre-agents-migration/**',
    ],
  },
  KATA_IMPORT_ALIASES,
  CLI_IMPORT_CLOSURE,
  reportOnly(KATA_RULES),
  reportOnly(KATA_PLAYWRIGHT),
  ...KATA_SHAPE.map(reportOnly),
);
