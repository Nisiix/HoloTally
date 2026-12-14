import { defineConfig } from 'vitest/config';

// Gestori delle API e moduli condivisi riusati dal Worker (worker/src/rotte/funzioni.ts).
export default defineConfig({
  test: { name: 'supabase', include: ['functions/**/*.test.ts'] },
});
