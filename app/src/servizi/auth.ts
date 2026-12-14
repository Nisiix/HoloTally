/**
 * Accesso con Better Auth (`/api/auth` sul Worker, stessa origine): codice di 6 cifre per email
 * o Google. La sessione è un cookie httpOnly che il browser invia da solo; il client si carica
 * a richiesta (import dinamico) così la landing non scarica la libreria.
 */
import { codiceDa, ErroreServizio } from './errori.ts';
import { PERCORSO_API } from './http.ts';

/** Utente della sessione: solo ciò che serve all'interfaccia. */
export interface UtenteSessione {
  id: string;
  email: string | null;
}

interface RispostaAuth<T = unknown> {
  data: T | null;
  error: unknown;
}

/** Sottoinsieme del client di Better Auth usato dall'app (sostituibile nei test). */
export interface ClientAuth {
  emailOtp: { sendVerificationOtp(d: { email: string; type: 'sign-in' }): Promise<RispostaAuth> };
  signIn: {
    emailOtp(d: { email: string; otp: string }): Promise<RispostaAuth>;
    social(d: { provider: 'google'; callbackURL: string; errorCallbackURL: string }): Promise<RispostaAuth>;
  };
  getSession(): Promise<RispostaAuth<{ user?: { id?: unknown; email?: unknown } } | null>>;
  signOut(): Promise<RispostaAuth>;
}

export const PERCORSO_AUTH = `${PERCORSO_API}/auth`;

let client: Promise<ClientAuth> | null = null;
let clientDiTest: ClientAuth | null = null;

function caricaClient(): Promise<ClientAuth> {
  if (clientDiTest) return Promise.resolve(clientDiTest);
  client ??= Promise.all([import('better-auth/client'), import('better-auth/client/plugins')])
    .then(
      ([{ createAuthClient }, { emailOTPClient }]) =>
        // baseURL esplicito: stessa origine dell'app, mai dedotto da variabili d'ambiente.
        createAuthClient({
          baseURL: window.location.origin,
          basePath: PERCORSO_AUTH,
          plugins: [emailOTPClient()],
        }) as unknown as ClientAuth,
    )
    .catch((e: unknown) => {
      client = null;
      throw e;
    });
  return client;
}

/** Esegue una chiamata del client e trasforma `{ error }` o un'eccezione in `ErroreServizio`. */
async function esegui<T>(chiamata: (c: ClientAuth) => Promise<RispostaAuth<T>>): Promise<T | null> {
  try {
    const { data, error } = await chiamata(await caricaClient());
    if (error) throw new ErroreServizio(codiceDa(error));
    return data;
  } catch (e) {
    if (e instanceof ErroreServizio) throw e;
    throw new ErroreServizio(codiceDa(e) === 'errore_interno' ? 'rete' : codiceDa(e));
  }
}

/** Invia il codice di accesso (l'account nasce al primo accesso). */
export async function inviaCodice(email: string): Promise<void> {
  await esegui((c) => c.emailOtp.sendVerificationOtp({ email, type: 'sign-in' }));
}

/** Verifica il codice: se è giusto il Worker imposta il cookie di sessione. */
export async function verificaCodice(email: string, codice: string): Promise<void> {
  await esegui((c) => c.signIn.emailOtp({ email, otp: codice }));
}

/**
 * Accesso con Google: il client porta il browser su Google e poi su `destinazione`
 * (percorso interno), oppure su Accedi se l'accesso non va a buon fine.
 */
export async function accediConGoogle(destinazione: string, paginaErrore: string): Promise<void> {
  await esegui((c) => c.signIn.social({ provider: 'google', callbackURL: destinazione, errorCallbackURL: paginaErrore }));
}

/** Utente della sessione attuale, null se non c'è (o se l'API non risponde). */
export async function leggiSessione(): Promise<UtenteSessione | null> {
  const dati = await esegui((c) => c.getSession());
  const id = dati?.user?.id;
  if (typeof id !== 'string' || !id) return null;
  const email = dati?.user?.email;
  return { id, email: typeof email === 'string' ? email : null };
}

export async function esci(): Promise<void> {
  await esegui((c) => c.signOut());
}

/** Solo per i test: sostituisce il client (null = client reale). */
export function impostaClientAuthPerTest(c: ClientAuth | null): void {
  clientDiTest = c;
  client = null;
}
