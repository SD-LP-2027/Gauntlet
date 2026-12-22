/** Indirizzo del backend: deve coincidere con PORTA di backend/.env. */
const BACKEND = "http://localhost:3001";

/** Chiave di sessionStorage sotto cui si salva la sessione { indirizzo, token, scadenza }. */
const CHIAVE_SESSIONE = "gauntlet.sessione";

/**
 * Restituisce la sessione salvata, se esiste e non è scaduta.
 * Se è scaduta (o rovinata) la cancella.
 *
 * @returns {{ indirizzo: string, token: string, scadenza: string } | null} La sessione oppure null.
 */
export function leggiSessione() {
  const testo = sessionStorage.getItem(CHIAVE_SESSIONE);
  if (testo === null) {
    return null;
  }
  try {
    const sessione = JSON.parse(testo);
    if (Date.now() < Date.parse(sessione.scadenza)) {
      return sessione;
    }
  } catch {
    // Testo non JSON: si tratta come una sessione scaduta.
  }
  esci();
  return null;
}

/**
 * Esce: cancella la sessione salvata.
 */
export function esci() {
  sessionStorage.removeItem(CHIAVE_SESSIONE);
}

/**
 * Chiamata HTTP al backend, usata da tutte le funzioni di questo file.
 *
 * @param {string} percorso Percorso dopo l'indirizzo del backend, per esempio "/api/registro/me".
 * @param {{ metodo?: string, corpo?: object, token?: string }} [opzioni]
 * @returns {Promise<any>} Il corpo JSON della risposta, oppure null per 204.
 * @throws {Error} Con il messaggio del backend e la proprietà stato (codice HTTP),
 *   oppure con un messaggio chiaro se il backend non è raggiungibile.
 */
async function chiamaBackend(percorso, { metodo = "GET", corpo, token } = {}) {
  const intestazioni = {};
  if (corpo !== undefined) {
    intestazioni["Content-Type"] = "application/json";
  }
  if (token !== undefined) {
    intestazioni.Authorization = `Bearer ${token}`;
  }

  let risposta;
  try {
    risposta = await fetch(BACKEND + percorso, {
      method: metodo,
      headers: intestazioni,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
  } catch {
    // fetch fallisce senza risposta se il backend è spento o se CORS blocca la chiamata.
    throw new Error(
      `Backend non raggiungibile su ${BACKEND}: è avviato? Il frontend è aperto su http://localhost:5173?`,
    );
  }

  if (risposta.status === 204) {
    return null;
  }

  let dati = {};
  try {
    dati = await risposta.json();
  } catch {
    // Corpo vuoto o non JSON: resta l'oggetto vuoto.
  }

  if (!risposta.ok) {
    const errore = new Error(dati.errore ?? `Errore ${risposta.status}`);
    errore.stato = risposta.status;
    throw errore;
  }
  return dati;
}

/**
 * Chiede al backend una sfida per l'indirizzo (primo passo del login challenge-response).
 *
 * @param {string} indirizzo Indirizzo dell'account.
 * @returns {Promise<{ messaggio: string, scadenza: string }>} Il messaggio da firmare così com'è e la sua scadenza (ISO, 5 minuti).
 * @throws {Error} Se l'indirizzo non è valido o il backend non risponde.
 */
export async function chiediSfida(indirizzo) {
  return chiamaBackend(`/api/auth/sfida?indirizzo=${encodeURIComponent(indirizzo)}`);
}

/**
 * Invia al backend la firma della sfida; se è valida salva la sessione.
 *
 * @param {string} indirizzo Indirizzo che ha firmato.
 * @param {string} firma Firma del messaggio ricevuto da chiediSfida.
 * @returns {Promise<{ indirizzo: string, token: string, scadenza: string }>} La sessione salvata.
 * @throws {Error} Se la firma non è valida o il nonce è scaduto o già usato (serve una sfida nuova).
 */
export async function verificaFirma(indirizzo, firma) {
  const { token, scadenza } = await chiamaBackend("/api/auth/verifica", {
    metodo: "POST",
    corpo: { indirizzo, firma },
  });
  const sessione = { indirizzo, token, scadenza };
  sessionStorage.setItem(CHIAVE_SESSIONE, JSON.stringify(sessione));
  return sessione;
}

/**
 * Chiamata generica a una rotta protetta del backend, con il token della sessione.
 * Su 401 (token mancante o scaduto) cancella anche la sessione.
 *
 * @example
 * // Issue13/Issue14, rotte del registro:
 * await richiesta("/api/registro", { metodo: "POST", corpo: { matricola: "0123456789" } });
 * const { matricola } = await richiesta("/api/registro/me");
 * await richiesta("/api/registro/me", { metodo: "DELETE" }); // restituisce null (204)
 *
 * @param {string} percorso Percorso della rotta, per esempio "/api/registro/me".
 * @param {{ metodo?: string, corpo?: object }} [opzioni] Metodo HTTP (predefinito GET) e corpo JSON.
 * @returns {Promise<any>} Il corpo JSON della risposta, oppure null per 204.
 * @throws {Error} Con il messaggio del backend e la proprietà stato (codice HTTP).
 */
export async function richiesta(percorso, { metodo = "GET", corpo } = {}) {
  const sessione = leggiSessione();
  try {
    return await chiamaBackend(percorso, { metodo, corpo, token: sessione?.token });
  } catch (errore) {
    if (errore.stato === 401) {
      esci();
    }
    throw errore;
  }
}
