import { beforeAll } from 'vitest';
import { emptyDatabase } from './helpers.js';

// Postgres takes a few seconds to start on a busy computer. That is not the first test's fault.
beforeAll(async () => { await emptyDatabase(); }, 60_000);
