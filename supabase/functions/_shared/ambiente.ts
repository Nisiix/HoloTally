/** Lettura delle variabili d'ambiente nelle Edge Functions (solo Deno: usato dagli index.ts). */
import type { ConfigCors } from './cors.ts';

/** Valore della variabile, o undefined se assente o vuota. */
export function env(nome: string): string | undefined {
  const valore = Deno.env.get(nome)?.trim();
  return valore ? valore : undefined;
}

/** Stack locale di Supabase (supabase start / functions serve): consente le origini localhost. */
export function inSviluppo(): boolean {
  return /localhost|127\.0\.0\.1|kong|host\.docker\.internal/.test(env('SUPABASE_URL') ?? '');
}

export function configCors(): ConfigCors {
  return { appUrl: env('APP_URL') ?? '', sviluppo: inSviluppo() };
}
