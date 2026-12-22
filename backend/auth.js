import crypto from "node:crypto";
import { getAddress, isAddress, verifyMessage } from "ethers";

/** Chain ID della rete locale di Hardhat, scritto nel messaggio da firmare. */
const CHAIN_ID = 31337;

/** Durata di una sfida (nonce): 5 minuti, in millisecondi. */
const DURATA_SFIDA_MS = 5 * 60 * 1000;

/** Durata di una sessione (token): 1 ora, in millisecondi. */
const DURATA_SESSIONE_MS = 60 * 60 * 1000;

/**
 * Costruisce il messaggio da firmare per il login (sezione 6.2 del piano,
 * ispirato a "Sign-In with Ethereum", EIP-4361). Si usa sia quando si emette
 * la sfida sia quando si verifica la firma, così il testo è identico.
 *
 * @param {string} indirizzo Indirizzo in forma checksum.
 * @param {string} uri Origine del frontend (ORIGINE_FRONTEND).
 * @param {{ nonce: string, emesso: number, scadenza: number }} sfida Dati salvati della sfida (date in millisecondi).
 * @returns {string} Il messaggio, con le righe separate da "\n".
 */
function costruisciMessaggio(indirizzo, uri, sfida) {
  return [
    "Gauntlet vuole che tu acceda con il tuo account Ethereum:",
    indirizzo,
    "",
    "Questa firma serve solo ad accedere e non autorizza alcuna transazione.",
    "",
    `URI: ${uri}`,
    `Chain ID: ${CHAIN_ID}`,
    `Nonce: ${sfida.nonce}`,
    `Emesso il: ${new Date(sfida.emesso).toISOString()}`,
    `Scade il: ${new Date(sfida.scadenza).toISOString()}`,
  ].join("\n");
}

/**
 * Crea la parte di autenticazione del backend: login senza password con la
 * firma di un nonce (schema challenge-response, L4).
 * Sfide e sessioni stanno solo in memoria, in due Map.
 *
 * @param {object} opzioni
 * @param {string} opzioni.origine Origine del frontend, scritta come URI nel messaggio.
 * @param {() => number} opzioni.ora Funzione che restituisce i millisecondi correnti.
 * @returns {{ sfida: Function, verifica: Function, richiediLogin: Function }}
 *   I gestori di GET /api/auth/sfida e POST /api/auth/verifica e il middleware per le rotte protette.
 */
export function creaAuth({ origine, ora }) {
  /** indirizzo checksum → { nonce, emesso, scadenza } */
  const sfide = new Map();
  /** token → { indirizzo, scadenza } */
  const sessioni = new Map();

  /**
   * GET /api/auth/sfida?indirizzo=0x…
   * Emette una sfida nuova per l'indirizzo e restituisce il messaggio da firmare.
   * Una nuova sfida per lo stesso indirizzo sostituisce la precedente.
   *
   * Risposte: 200 { messaggio, scadenza } · 400 indirizzo non valido.
   */
  function sfida(req, res) {
    const indirizzo = req.query.indirizzo;
    if (typeof indirizzo !== "string" || !isAddress(indirizzo)) {
      return res.status(400).json({ errore: "Indirizzo non valido." });
    }
    const account = getAddress(indirizzo);

    // Schema challenge-response (L4): il server genera un nonce casuale,
    // valido 5 minuti, che il client deve firmare con la propria chiave.
    const emesso = ora();
    const nuovaSfida = {
      nonce: crypto.randomBytes(16).toString("hex"),
      emesso,
      scadenza: emesso + DURATA_SFIDA_MS,
    };
    sfide.set(account, nuovaSfida);

    res.json({
      messaggio: costruisciMessaggio(account, origine, nuovaSfida),
      scadenza: new Date(nuovaSfida.scadenza).toISOString(),
    });
  }

  /**
   * POST /api/auth/verifica { indirizzo, firma }
   * Ricostruisce il messaggio della sfida, controlla la firma e, se è valida,
   * rilascia un token di sessione casuale valido 1 ora.
   *
   * Risposte: 200 { token, scadenza } · 400 dati mancanti ·
   * 401 firma non valida, nonce inesistente, già usato o scaduto.
   */
  function verifica(req, res) {
    const { indirizzo, firma } = req.body ?? {};
    if (typeof indirizzo !== "string" || typeof firma !== "string" || !isAddress(indirizzo)) {
      return res.status(400).json({ errore: "Indirizzo o firma mancanti o non validi." });
    }
    const account = getAddress(indirizzo);

    // Schema challenge-response (L4): il nonce si cancella subito, a ogni
    // tentativo, anche se poi la verifica fallisce. Così è usabile una sola volta.
    const salvata = sfide.get(account);
    sfide.delete(account);

    if (salvata === undefined || ora() > salvata.scadenza) {
      return res.status(401).json({ errore: "Nonce inesistente, già usato o scaduto." });
    }

    const messaggio = costruisciMessaggio(account, origine, salvata);
    let recuperato;
    try {
      recuperato = verifyMessage(messaggio, firma);
    } catch {
      return res.status(401).json({ errore: "Firma non valida." });
    }
    if (recuperato !== account) {
      return res.status(401).json({ errore: "Firma non valida." });
    }

    const token = crypto.randomBytes(32).toString("hex");
    const scadenza = ora() + DURATA_SESSIONE_MS;
    sessioni.set(token, { indirizzo: account, scadenza });

    res.json({ token, scadenza: new Date(scadenza).toISOString() });
  }

  /**
   * Middleware per le rotte protette: legge "Authorization: Bearer <token>"
   * e, se la sessione esiste e non è scaduta, mette l'indirizzo in req.indirizzo.
   *
   * Risposte: 401 se il token manca, non esiste o è scaduto (in quel caso lo cancella).
   */
  function richiediLogin(req, res, next) {
    const intestazione = req.get("Authorization") ?? "";
    const token = intestazione.startsWith("Bearer ") ? intestazione.slice("Bearer ".length) : "";

    const sessione = sessioni.get(token);
    if (sessione === undefined) {
      return res.status(401).json({ errore: "Accesso richiesto." });
    }
    if (ora() > sessione.scadenza) {
      sessioni.delete(token);
      return res.status(401).json({ errore: "Sessione scaduta: accedi di nuovo." });
    }

    req.indirizzo = sessione.indirizzo;
    next();
  }

  return { sfida, verifica, richiediLogin };
}
