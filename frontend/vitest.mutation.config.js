import { defineConfig } from 'vitest/config';

// Stryker's test config. Standalone rather than merged from vitest.config.js:
// Stryker runs in a sandbox copy of this package, where vitest.config.js's
// import of ../mutation-targets.mjs does not resolve, and coverage thresholds
// are the unit job's gate, not Stryker's. Keep `test` in step with vitest.config.js.
export default defineConfig({
  test: {
    environment: 'node',
    // A mutant that loads with its file runs every test; the unit job tries all 200 inputs.
    env: { FC_RUNS: '40' },
    include: ['test/**/*.test.js'],
    exclude: [
      // Instrumented code is many times slower, so a timing bound would measure Stryker, not the code.
      '**/*.performance.test.js',
      // A mutant that only random input finds would be killed by chance.
      'test/tripProperties.test.js',
      'test/weatherProperties.test.js',
      // It looks for words in the source, which Stryker has rewritten; the unit job runs it.
      'test/tripRefusals.test.js',
      '**/node_modules/**',
    ],
    setupFiles: ['test/fast-check.setup.js', 'test/noNetwork.setup.js'],
    // Vitest adds its `github-actions` reporter under GITHUB_ACTIONS; a killed
    // mutant is an expected failure, not an annotation.
    reporters: ['dot'],
  },
});
