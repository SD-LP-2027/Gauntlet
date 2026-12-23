import { useEffect, useState } from "react";
import { richiesta } from "../servizi/api.js";

/** Una matricola è formata da esattamente 10 cifre (lo stesso controllo del backend). */
const FORMATO_MATRICOLA = /^\d{10}$/;

/**
 * Legge gli attestati dello studente. Gli eventi ConsegnaRiuscita dicono quali livelli ha
 * risolto; il contratto Attestato conferma il numero dell'attestato e il proprietario.
 *
 * @param {string} indirizzo Indirizzo dello studente.
 * @param {object} contratti Contratti restituiti da creaContratti.
 * @returns {Promise<{ tokenId: bigint, nomeLivello: string }[]>} Gli attestati, dal più vecchio.
 */
async function leggiAttestati(indirizzo, contratti) {
  const { gauntlet, attestato } = contratti;
  const eventi = await gauntlet.queryFilter(gauntlet.filters.ConsegnaRiuscita(indirizzo), 0);

  const attestati = [];
  for (const evento of eventi) {
    const { idLivello, punti } = evento.args;
    // 0 punti: il livello era già risolto, quindi non è stato coniato un altro attestato.
    if (punti > 0n) {
      const tokenId = await attestato.attestatoDi(indirizzo, idLivello);
      if ((await attestato.ownerOf(tokenId)) === indirizzo) {
        const livello = contratti.livelli.find(({ id }) => id === Number(idLivello));
        attestati.push({ tokenId, nomeLivello: livello?.nome ?? `Livello ${idLivello}` });
      }
    }
  }
  return attestati;
}

/**
 * Pagina Profilo: indirizzo, punteggio e attestati (dalla blockchain) e matricola
 * (salva / cancella, solo sul backend).
 *
 * @param {object} props Le stesse per tutte le pagine, passate da App.
 * @param {string} props.indirizzo Indirizzo dell'utente connesso (forma checksum).
 * @param {object} props.contratti
 *   Oggetti Contract restituiti da creaContratti (gauntlet, attestato, cassaforte, tagliaIngenua, tagliaSicura, livelli).
 * @param {import("ethers").JsonRpcSigner} props.signer Signer di MetaMask.
 * @returns {JSX.Element}
 */
export default function Profilo({ indirizzo, contratti, signer }) {
  // Dati sulla blockchain: { punteggio, attestati }; null finché la lettura non è finita.
  const [dati, setDati] = useState(null);
  const [erroreDati, setErroreDati] = useState("");

  // Matricola salvata sul backend; null se non c'è.
  const [matricola, setMatricola] = useState(null);
  // Testo scritto nel campo del form.
  const [campo, setCampo] = useState("");
  const [messaggio, setMessaggio] = useState("");
  const [erroreMatricola, setErroreMatricola] = useState("");
  // true mentre si aspetta il backend (anche all'apertura): i pulsanti sono disattivati.
  const [occupato, setOccupato] = useState(true);

  /** Legge punteggio e attestati dai contratti. */
  async function caricaDati() {
    try {
      const punteggio = await contratti.gauntlet.punteggio(indirizzo);
      const attestati = await leggiAttestati(indirizzo, contratti);
      setDati({ punteggio, attestati });
    } catch (e) {
      setErroreDati(`Lettura del profilo non riuscita: ${e.shortMessage ?? e.message}`);
    }
  }

  /**
   * Esegue una chiamata al backend: azzera i messaggi, disattiva i pulsanti e
   * mostra l'eventuale errore.
   *
   * @param {() => Promise<void>} operazione Chiamata da eseguire.
   */
  async function conBackend(operazione) {
    setMessaggio("");
    setErroreMatricola("");
    setOccupato(true);
    try {
      await operazione();
    } catch (e) {
      setErroreMatricola(e.stato === 401 ? "Sessione scaduta: premi Esci e accedi di nuovo." : e.message);
    } finally {
      setOccupato(false);
    }
  }

  /** Chiede al backend la matricola salvata per questo indirizzo. */
  async function leggiMatricola() {
    try {
      const risposta = await richiesta("/api/registro/me");
      setMatricola(risposta.matricola);
    } catch (e) {
      // 404 vuol dire "nessuna matricola salvata": non è un errore da mostrare.
      if (e.stato !== 404) {
        throw e;
      }
    }
  }

  /** Controlla il formato e salva la matricola; se ce n'era già una, la sostituisce. */
  async function salva(evento) {
    // Senza questa riga il browser ricaricherebbe la pagina.
    evento.preventDefault();
    if (!FORMATO_MATRICOLA.test(campo)) {
      setMessaggio("");
      setErroreMatricola("La matricola deve avere esattamente 10 cifre.");
      return;
    }
    await conBackend(async () => {
      const risposta = await richiesta("/api/registro", { metodo: "POST", corpo: { matricola: campo } });
      setMatricola(risposta.matricola);
      setCampo("");
      setMessaggio("Matricola salvata.");
    });
  }

  /** Cancella la matricola dal server (diritto alla cancellazione). */
  async function cancella() {
    await conBackend(async () => {
      await richiesta("/api/registro/me", { metodo: "DELETE" });
      setMatricola(null);
      setMessaggio("Matricola cancellata dal server.");
    });
  }

  // All'apertura della pagina: dati dalla blockchain e matricola dal backend, in modo indipendente.
  useEffect(() => {
    caricaDati();
    conBackend(leggiMatricola);
  }, []);

  return (
    <section>
      <h2>Profilo</h2>
      <p>
        Indirizzo: <span className="indirizzo">{indirizzo}</span>
      </p>

      {erroreDati && <p className="errore">{erroreDati}</p>}
      {dati === null && !erroreDati && <p>Caricamento del profilo…</p>}
      {dati !== null && (
        <>
          <p>{`Punteggio: ${dati.punteggio} punti`}</p>
          <h3>Attestati</h3>
          {dati.attestati.length === 0 ? (
            <p>Nessun attestato: risolvi una sfida per ottenerne uno.</p>
          ) : (
            <>
              <ul>
                {dati.attestati.map(({ tokenId, nomeLivello }) => (
                  <li key={tokenId.toString()}>{`Attestato n. ${tokenId} – ${nomeLivello}`}</li>
                ))}
              </ul>
              <p className="nota">Gli attestati non sono trasferibili: restano legati al tuo indirizzo.</p>
            </>
          )}
        </>
      )}

      <h3>Matricola</h3>
      <p className="nota">
        La matricola è l'unico dato personale di Gauntlet e non va mai sulla blockchain: resta solo sul server del
        corso (backend/data/registro.json), collegata al tuo indirizzo. Sulla catena ci sono solo il tuo indirizzo, i
        punti e gli attestati, che sono pubblici e non si possono cancellare. La matricola invece puoi cancellarla
        quando vuoi (diritto alla cancellazione, GDPR). Solo il docente può leggere l'elenco completo.
      </p>
      {matricola !== null && (
        <p>
          Matricola salvata: <strong>{matricola}</strong>{" "}
          <button onClick={cancella} disabled={occupato}>
            Cancella la matricola
          </button>
        </p>
      )}
      <form onSubmit={salva}>
        <label>
          Matricola (10 cifre):{" "}
          <input
            type="text"
            inputMode="numeric"
            maxLength={10}
            value={campo}
            onChange={(evento) => setCampo(evento.target.value)}
          />
        </label>{" "}
        <button type="submit" disabled={occupato}>
          Salva
        </button>
      </form>
      {messaggio && <p>{messaggio}</p>}
      {erroreMatricola && <p className="errore">{erroreMatricola}</p>}
    </section>
  );
}
