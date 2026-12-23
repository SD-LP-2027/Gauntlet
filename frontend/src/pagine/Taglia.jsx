import {
  AbiCoder,
  ZeroAddress,
  encodeBytes32String,
  formatEther,
  hexlify,
  isHexString,
  keccak256,
  randomBytes,
  toUtf8Bytes,
} from "ethers";
import { useEffect, useState } from "react";
import StatoTransazione, { descriviErrore, eseguiTransazione } from "../componenti/StatoTransazione.jsx";

/** Per ogni stato dell'impegno, il testo da mostrare. */
const TESTI_IMPEGNO = {
  nessuno: "Nessun impegno registrato.",
  registrato: "Impegno registrato: ora puoi rivelare.",
  senzaSale: "Il sale di questo impegno non è in questo browser: fai un impegno nuovo.",
};

/**
 * Trasforma il testo del campo nei 32 byte che vogliono i contratti.
 *
 * @param {string} testo Una parola (al massimo 31 byte) oppure i 32 byte in esadecimale letti dallo storage.
 * @returns {string} La parola come bytes32 in esadecimale.
 * @throws {Error} Con un messaggio chiaro se il testo è vuoto o troppo lungo.
 */
function convertiParola(testo) {
  const parola = testo.trim();
  if (parola === "") {
    throw new Error("Scrivi la parola.");
  }
  if (isHexString(parola, 32)) {
    return parola;
  }
  if (toUtf8Bytes(parola).length > 31) {
    throw new Error("Parola troppo lunga: al massimo 31 byte, oppure 32 byte in esadecimale (0x e 64 cifre).");
  }
  return encodeBytes32String(parola);
}

/**
 * Calcola l'hash dell'impegno come fa TagliaSicura: keccak256(abi.encode(parola, sale, indirizzo)).
 *
 * @param {string} parola Parola come bytes32.
 * @param {string} sale Sale come bytes32.
 * @param {string} indirizzo Indirizzo di chi si impegna: un altro account non può riusare l'impegno.
 * @returns {string} L'hash, che non fa risalire alla parola.
 */
function calcolaImpegno(parola, sale, indirizzo) {
  // PATTERN: Commit-Reveal (L7)
  return keccak256(AbiCoder.defaultAbiCoder().encode(["bytes32", "bytes32", "address"], [parola, sale, indirizzo]));
}

/**
 * Legge parola e sale salvati in localStorage.
 *
 * @param {string} chiave Chiave di localStorage.
 * @returns {{ parola: string, sale: string } | null} null se i dati mancano o sono rovinati.
 */
function leggiSalvati(chiave) {
  try {
    const { parola, sale } = JSON.parse(localStorage.getItem(chiave));
    return isHexString(parola, 32) && isHexString(sale, 32) ? { parola, sale } : null;
  } catch {
    // Niente di salvato (null) o testo non JSON: è come non avere dati.
    return null;
  }
}

/**
 * Dati e pulsanti di una delle due taglie.
 *
 * @param {object} props
 * @param {import("ethers").Contract} props.taglia Contratto TagliaIngenua o TagliaSicura.
 * @param {boolean} props.sicura true per TagliaSicura (commit-reveal).
 * @param {string} props.indirizzo Indirizzo dell'utente connesso (forma checksum).
 * @param {import("ethers").JsonRpcSigner} props.signer Signer di MetaMask.
 * @param {object | null} props.stato Stato dell'ultima transazione.
 * @param {(stato: object) => void} props.setStato Funzione che aggiorna lo stato.
 * @returns {JSX.Element}
 */
function SchedaTaglia({ taglia, sicura, indirizzo, signer, stato, setStato }) {
  // Dati letti dalla catena; null finché non sono arrivati.
  const [dati, setDati] = useState(null);
  const [errore, setErrore] = useState("");
  const [testo, setTesto] = useState("");

  // Una chiave per contratto e account: due account sullo stesso browser non si sovrascrivono.
  const chiave = `gauntlet.impegno.${taglia.target}.${indirizzo}`;

  /** Confronta l'impegno sulla catena con parola e sale salvati nel browser. */
  async function leggiStatoImpegno() {
    const { hash, blocco } = await taglia.impegni(indirizzo);
    if (blocco === 0n) {
      return "nessuno";
    }
    const salvati = leggiSalvati(chiave);
    if (salvati !== null && calcolaImpegno(salvati.parola, salvati.sale, indirizzo) === hash) {
      return "registrato";
    }
    return "senzaSale";
  }

  /** Rilegge tutto dalla catena. */
  async function aggiorna() {
    setErrore("");
    try {
      const vincitore = await taglia.vincitore();
      if (sicura && vincitore === indirizzo) {
        // Taglia vinta: parola e sale non servono più.
        localStorage.removeItem(chiave);
      }
      setDati({
        vincitore,
        saldo: await signer.provider.getBalance(taglia.target),
        daRitirare: await taglia.daRitirare(indirizzo),
        impegno: sicura ? await leggiStatoImpegno() : null,
      });
    } catch (e) {
      setErrore(descriviErrore(e));
    }
  }

  useEffect(() => {
    aggiorna();
  }, []);

  /** Esegue una transazione e poi rilegge i dati, qualunque sia l'esito. */
  async function esegui(invia) {
    await eseguiTransazione(invia, setStato);
    await aggiorna();
  }

  /** TagliaIngenua: invia la parola in chiaro. */
  async function rispondi() {
    const parola = convertiParola(testo);
    await taglia.rispondi.staticCall(parola);
    return taglia.rispondi(parola);
  }

  /** TagliaSicura, prima fase: alla catena arriva solo l'hash. */
  async function impegna() {
    const parola = convertiParola(testo);
    // Sale nuovo ogni volta, da un generatore crittografico: Math.random sarebbe prevedibile.
    const sale = hexlify(randomBytes(32));
    const hash = calcolaImpegno(parola, sale, indirizzo);
    await taglia.impegna.staticCall(hash);
    // Si salva PRIMA dell'invio: se la scheda si chiude subito dopo, senza sale non si può più rivelare.
    localStorage.setItem(chiave, JSON.stringify({ parola, sale }));
    return taglia.impegna(hash);
  }

  /** TagliaSicura, seconda fase: solo qui parola e sale lasciano il browser. */
  async function rivela() {
    const salvati = leggiSalvati(chiave);
    if (salvati === null) {
      throw new Error(TESTI_IMPEGNO.senzaSale);
    }
    const { parola, sale } = salvati;
    // Si simula sul blocco in attesa, cioè quello in cui finirà la transazione. Senza blockTag si userebbe
    // l'ultimo blocco, che sul nodo Hardhat è proprio quello dell'impegno: darebbe sempre
    // RivelazioneTroppoPresto. Aspettare non serve: il nodo crea un blocco solo quando arriva una transazione.
    await taglia.rivela.staticCall(parola, sale, { blockTag: "pending" });
    return taglia.rivela(parola, sale);
  }

  // PATTERN: Pull over Push (L7)
  /** Il vincitore va a prendersi il premio con una transazione separata. */
  async function ritira() {
    await taglia.ritira.staticCall();
    return taglia.ritira();
  }

  if (dati === null) {
    return errore ? (
      <>
        <p className="errore">{errore}</p>
        <button onClick={aggiorna}>Aggiorna</button>
      </>
    ) : (
      <p>Lettura della taglia…</p>
    );
  }

  const inAttesa = stato?.stato === "in attesa";
  const giaVinta = dati.vincitore !== ZeroAddress;

  return (
    <>
      <button onClick={aggiorna}>Aggiorna</button>
      {errore && <p className="errore">{errore}</p>}
      <p>
        {giaVinta ? "Taglia già vinta. Saldo rimasto nel contratto: " : "Premio in palio: "}
        {formatEther(dati.saldo)} ETH
      </p>
      {giaVinta && <p className="nota">Il saldo resta nel contratto finché il vincitore non lo ritira.</p>}
      <p>
        Vincitore: {giaVinta ? <span className="indirizzo">{dati.vincitore}</span> : "nessuno"}
        {dati.vincitore === indirizzo && " (sei tu!)"}
      </p>
      <p>
        Puoi ritirare: {formatEther(dati.daRitirare)} ETH{" "}
        <button onClick={() => esegui(ritira)} disabled={inAttesa || dati.daRitirare === 0n}>
          Ritira
        </button>
      </p>

      {!giaVinta && (
        <>
          <p>
            <label>
              Parola (testo, oppure 32 byte in esadecimale):{" "}
              <input value={testo} onChange={(evento) => setTesto(evento.target.value)} />
            </label>
          </p>
          {sicura ? (
            <>
              <p>{TESTI_IMPEGNO[dati.impegno]}</p>
              <button onClick={() => esegui(impegna)} disabled={inAttesa}>
                Impegna
              </button>{" "}
              <button onClick={() => esegui(rivela)} disabled={inAttesa || dati.impegno !== "registrato"}>
                Rivela
              </button>
              <p className="nota">
                Impegna invia solo un hash della parola del campo. Rivela usa la parola e il sale salvati in questo
                browser con l'ultimo impegno. Se hai sbagliato parola, fai un impegno nuovo: sostituisce il precedente.
              </p>
            </>
          ) : (
            <>
              <button onClick={() => esegui(rispondi)} disabled={inAttesa}>
                Rispondi
              </button>
              <p className="nota">
                Attenzione: la parola viaggia in chiaro nella transazione. Un bot può copiarla e arrivare prima di te.
              </p>
            </>
          )}
        </>
      )}
    </>
  );
}

/**
 * Pagina Taglia: si sceglie tra la taglia ingenua (rispondi) e quella sicura
 * (impegna e poi rivela); in entrambe il vincitore ritira il premio.
 *
 * @param {object} props Le stesse per tutte le pagine, passate da App.
 * @param {string} props.indirizzo Indirizzo dell'utente connesso (forma checksum).
 * @param {object} props.contratti
 *   Oggetti Contract restituiti da creaContratti (gauntlet, attestato, cassaforte, tagliaIngenua, tagliaSicura, livelli).
 * @param {import("ethers").JsonRpcSigner} props.signer Signer di MetaMask.
 * @returns {JSX.Element}
 */
export default function Taglia({ indirizzo, contratti, signer }) {
  const [sicura, setSicura] = useState(false);
  // Sta qui e non nella scheda: durante una transazione non si può cambiare taglia.
  const [stato, setStato] = useState(null);
  const inAttesa = stato?.stato === "in attesa";

  function scegli(nuovaScelta) {
    setSicura(nuovaScelta);
    setStato(null);
  }

  return (
    <section>
      <h2>Taglia {sicura ? "sicura" : "ingenua"}</h2>
      <p>
        <button onClick={() => scegli(false)} disabled={inAttesa || !sicura}>
          Ingenua
        </button>{" "}
        <button onClick={() => scegli(true)} disabled={inAttesa || sicura}>
          Sicura
        </button>
      </p>
      {/* Con una key diversa React ricrea la scheda: i dati di una taglia non restano nell'altra. */}
      <SchedaTaglia
        key={sicura ? "sicura" : "ingenua"}
        taglia={sicura ? contratti.tagliaSicura : contratti.tagliaIngenua}
        sicura={sicura}
        indirizzo={indirizzo}
        signer={signer}
        stato={stato}
        setStato={setStato}
      />
      <StatoTransazione stato={stato} />
    </section>
  );
}
