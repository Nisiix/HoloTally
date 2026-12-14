import { existsSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

// Un progetto di test per ogni parte del monorepo; `npm test` esegue l'intera suite.
export default defineConfig({
  test: {
    projects: ['packages/*', 'supabase', 'indexer', 'app', 'worker'].filter((p) => p.includes('*') || existsSync(p)),
  },
});
