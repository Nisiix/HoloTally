import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { name: 'supabase', include: ['test/**/*.test.ts', 'functions/**/*.test.ts'], testTimeout: 30_000 },
});
