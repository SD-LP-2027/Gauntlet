import { Award, IdCard, Puzzle, Save, ShieldCheck, Star, Trash2, User } from "lucide-react";
import { useEffect, useId, useState } from "react";
import {
  Comparsa,
  Etichetta,
  ICONE_LIVELLI,
  Indirizzo,
  Messaggio,
  Pulsante,
  Scheda,
  Scheletro,
  StatoVuoto,
  TitoloPagina,
} from "../componenti/ui.jsx";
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
 * Avatar geometrico ricavato dall'indirizzo: una griglia 5 x 5 simmetrica. Le prime 15 cifre
 * decidono le celle delle prime tre colonne (cifra pari = cella piena); le altre due colonne
 * sono lo specchio delle prime due. Lo stesso indirizzo dà sempre lo stesso disegno.
 *
 * @param {{ indirizzo: string }} props
 * @returns {JSX.Element}
 */
function Avatar({ indirizzo }) {
  const idGradiente = useId();
  const celle = [];
  [...indirizzo.slice(2, 17)].forEach((cifra, indice) => {
    if (parseInt(cifra, 16) % 2 === 0) {
      const colonna = indice % 3;
      const riga = Math.floor(indice / 3);
      celle.push({ colonna, riga });
      if (colonna < 2) {
        celle.push({ colonna: 4 - colonna, riga });
      }
    }
  });
  return (
    <svg
      viewBox="-1 -1 7 7"
      aria-hidden="true"
      className="size-28 shrink-0 rounded-2xl border border-viola/40 bg-fondo shadow-lg shadow-viola/20"
    >
      <defs>
        {/* userSpaceOnUse: un solo gradiente su tutto il disegno, non uno per cella. */}
        <linearGradient id={idGradiente} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="5" y2="5">
          <stop offset="0" stopColor="var(--color-viola)" />
          <stop offset="1" stopColor="var(--color-ciano)" />
        </linearGradient>
      </defs>
      {celle.map(({ colonna, riga }) => (
        <rect
          key={`${colonna}-${riga}`}
          x={colonna + 0.04}
          y={riga + 0.04}
          width="0.92"
          height="0.92"
          rx="0.18"
          fill={`url(#${idGradiente})`}
        />
      ))}
    </svg>
  );
}

/**
 * Attestato disegnato come medaglia: esagono col gradiente e icona del livello.
 *
 * @param {object} props
 * @param {bigint} props.tokenId Numero dell'attestato.
 * @param {string} props.nomeLivello Nome del livello.
 * @param {string | undefined} props.slug Slug del livello, per l'icona.
 * @returns {JSX.Element}
 */
function Medaglia({ tokenId, nomeLivello, slug }) {
  const idGradiente = useId();
  const Icona = ICONE_LIVELLI[slug] ?? Puzzle;
  return (
    <div className="group relative flex h-full flex-col items-center gap-2 overflow-hidden rounded-2xl border border-bordo bg-fondo p-5 text-center transition hover:border-viola/60">
      {/* Riflesso che attraversa la medaglia al passaggio del mouse. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-1/2 -translate-x-[200%] -skew-x-12 bg-linear-to-r from-transparent via-white/15 to-transparent duration-700 motion-safe:transition-transform motion-safe:group-hover:translate-x-[300%]"
      />
      <div className="relative grid size-24 place-items-center">
        <svg viewBox="0 0 100 100" aria-hidden="true" className="absolute inset-0">
          <defs>
            <linearGradient id={idGradiente} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="var(--color-viola)" />
              <stop offset="1" stopColor="var(--color-ciano)" />
            </linearGradient>
          </defs>
          <polygon points="50,3 91,26 91,74 50,97 9,74 9,26" fill={`url(#${idGradiente})`} />
          <polygon
            points="50,11 84,30 84,70 50,89 16,70 16,30"
            fill="none"
            stroke="var(--color-fondo)"
            strokeOpacity="0.5"
            strokeWidth="1.5"
          />
        </svg>
        <Icona className="relative size-10 text-fondo" aria-hidden="true" />
      </div>
      <p className="font-titolo text-sm font-bold">{`Attestato n. ${tokenId}`}</p>
      <p className="text-sm text-testo-tenue">{nomeLivello}</p>
      <Etichetta tono="info">Non trasferibile</Etichetta>
    </div>
  );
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
    <section className="space-y-6">
      <TitoloPagina titolo="Profilo" icona={User} />

      {/* Tessera dello studente. */}
      <Comparsa>
        <Scheda className="bg-linear-to-br from-viola/20 via-superficie to-ciano/10">
          <div className="flex flex-col items-center gap-6 sm:flex-row">
            <Avatar indirizzo={indirizzo} />
            <div className="min-w-0 flex-1 text-center sm:text-left">
              <p className="text-xs font-semibold tracking-widest text-testo-tenue uppercase">Tessera dello studente</p>
              <div className="mt-2">
                <span className="text-sm text-testo-tenue">Indirizzo: </span>
                <Indirizzo valore={indirizzo} completo />
              </div>
              {dati === null && !erroreDati && (
                <div role="status" aria-label="Caricamento del profilo…" className="mt-4">
                  <Scheletro className="h-14" />
                </div>
              )}
              {dati !== null && (
                <dl className="mt-4 flex justify-center gap-10 sm:justify-start">
                  <div>
                    <dt className="flex items-center gap-1.5 text-sm text-testo-tenue">
                      <Star className="size-4 text-ciano" aria-hidden="true" />
                      Punteggio
                    </dt>
                    <dd className="font-titolo text-2xl font-bold">{`${dati.punteggio} punti`}</dd>
                  </div>
                  <div>
                    <dt className="flex items-center gap-1.5 text-sm text-testo-tenue">
                      <Award className="size-4 text-ciano" aria-hidden="true" />
                      Attestati
                    </dt>
                    <dd className="font-titolo text-2xl font-bold">{dati.attestati.length}</dd>
                  </div>
                </dl>
              )}
            </div>
          </div>
        </Scheda>
      </Comparsa>

      {erroreDati && <Messaggio tono="errore">{erroreDati}</Messaggio>}

      {dati === null && !erroreDati && <Scheletro className="h-64" />}
      {dati !== null && (
        <Comparsa ordine={1}>
          <Scheda titolo="Attestati" icona={Award}>
            {dati.attestati.length === 0 ? (
              <StatoVuoto icona={Award}>Nessun attestato: risolvi una sfida per ottenerne uno.</StatoVuoto>
            ) : (
              <>
                <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {dati.attestati.map(({ tokenId, nomeLivello }) => (
                    <li key={tokenId.toString()}>
                      <Medaglia
                        tokenId={tokenId}
                        nomeLivello={nomeLivello}
                        slug={contratti.livelli.find(({ nome }) => nome === nomeLivello)?.slug}
                      />
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-sm text-testo-tenue">
                  Gli attestati non sono trasferibili: restano legati al tuo indirizzo.
                </p>
              </>
            )}
          </Scheda>
        </Comparsa>
      )}

      <Comparsa ordine={2}>
        <Scheda titolo="Matricola" icona={IdCard}>
          <div className="space-y-5">
            <Messaggio tono="info" icona={ShieldCheck}>
              La matricola non va mai sulla blockchain: resta solo sul server del corso (backend/data/registro.json),
              collegata al tuo indirizzo, e puoi cancellarla quando vuoi (diritto alla cancellazione, GDPR). Anche il
              tuo indirizzo è un dato personale, pseudonimo: da solo non dice chi sei, ma chi lo collega a te vede i
              tuoi punti e attestati, che sulla catena sono pubblici e non si possono cancellare. Per questo il
              registro che collega indirizzo e matricola resta fuori catena e solo il docente può leggerlo.
            </Messaggio>
            {matricola !== null && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-bordo bg-fondo px-4 py-3">
                <p>
                  Matricola salvata: <strong className="font-mono">{matricola}</strong>
                </p>
                <Pulsante variante="pericolo" icona={Trash2} onClick={cancella} disabled={occupato}>
                  Cancella la matricola
                </Pulsante>
              </div>
            )}
            <form onSubmit={salva} className="flex flex-wrap items-end gap-3">
              <label className="flex-1 text-sm text-testo-tenue sm:max-w-xs">
                Matricola (10 cifre):
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={10}
                  value={campo}
                  onChange={(evento) => setCampo(evento.target.value)}
                  className="mt-1.5 block w-full font-mono text-base"
                />
              </label>
              <Pulsante type="submit" icona={Save} disabled={occupato}>
                Salva
              </Pulsante>
            </form>
            {messaggio && <Messaggio tono="successo">{messaggio}</Messaggio>}
            {erroreMatricola && <Messaggio tono="errore">{erroreMatricola}</Messaggio>}
          </div>
        </Scheda>
      </Comparsa>
    </section>
  );
}
