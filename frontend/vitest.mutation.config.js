import path from 'node:path';
import process from 'node:process';

import { defineConfig } from 'vitest/config';
import { BaseSequencer } from 'vitest/node';

/** A mutant is done with its first failing test, which is most likely one of the mutated module's own. */
class OwnTestsFirst extends BaseSequencer {
  async sort(files) {
    const sorted = await super.sort(files);
    const mutated = (this.ctx.config.related ?? []).map((file) => path.basename(file, '.js'));
    if (mutated.length !== 1) return sorted;
    const [own] = mutated;
    const rank = ({ moduleId }) => {
      const name = path.basename(moduleId, '.test.js');
      if (name === own) return 0;
      return name.startsWith(own) ? 1 : 2;
    };
    return sorted.toSorted((one, other) => rank(one) - rank(other));
  }
}

// Stryker's test config. Standalone rather than merged from vitest.config.js:
// Stryker runs in a sandbox copy of this package, where vitest.config.js's
// import of ../mutation-targets.mjs does not resolve, and coverage thresholds
// are the unit job's gate, not Stryker's. Keep `test` in step with vitest.config.js.
// Each mutant starts a new thread, which would compile Vitest anew.
process.env.NODE_COMPILE_CACHE ??= path.resolve('node_modules/.cache/mutation');

export default defineConfig({
  test: {
    environment: 'node',
    sequence: { sequencer: OwnTestsFirst },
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
      // The guide lies outside this package, so the sandbox has no copy of it.
      'test/userGuide.test.js',
      '**/node_modules/**',
    ],
    setupFiles: ['test/fast-check.setup.js', 'test/noNetwork.setup.js'],
    // Vitest adds its `github-actions` reporter under GITHUB_ACTIONS; a killed
    // mutant is an expected failure, not an annotation.
    reporters: ['dot'],
  },
});
