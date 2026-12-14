/** Punto d'ingresso del Worker "holotally": sito statico (app/dist) e API sotto /api. */
import type { Env } from './ambiente.ts';
import { creaWorker } from './app.ts';

const worker = creaWorker();

export default {
  fetch: (req, env) => worker.fetch(req, env),
  scheduled: async (controller, env) => worker.scheduled(controller, env),
} satisfies ExportedHandler<Env>;
