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
import { Crosshair, Eye, HandCoins, Lock, LockOpen, RefreshCw, Send, ShieldCheck, Trophy } from "lucide-react";
import { useEffect, useState } from "react";
import StatoTransazione, { descriviErrore, eseguiTransazione } from "../componenti/StatoTransazione.jsx";
import {
  Comparsa,
  Etichetta,
  Indirizzo,
  Messaggio,
  Passaggi,
  Pulsante,
  Scheda,
  Scheletro,
  TitoloPagina,
} from "../componenti/ui.jsx";

/** Per ogni stato dell'impegno, il testo da mostrare. */
const TESTI_IMPEGNO = {
  nessuno: "Nessun impegno registrato.",
  registrato: "Impegno registrato: ora puoi rivelare.",
  inAttesa: "Impegno registrato. Rivela si sblocca tra pochi blocchi:",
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

/** Aspetto delle due taglie: rosso e lucchetto aperto per l'ingenua, verde e scudo per la sicura. */
const ASPETTO_INGENUA = {
  titolo: "Taglia ingenua",
  Icona: LockOpen,
  etichetta: "Vulnerabile al front-running",
  tono: "errore",
  bordo: "ring-1 ring-errore/40 hover:shadow-errore/15",
  riquadro: "border-errore/30 bg-errore/10 text-errore",
};
const ASPETTO_SICURA = {
  titolo: "Taglia sicura",
  Icona: ShieldCheck,
  etichetta: "Commit-reveal",
  tono: "successo",
  bordo: "ring-1 ring-successo/40 hover:shadow-successo/15",
  riquadro: "border-successo/30 bg-successo/10 text-successo",
};

/** Intervallo tra i blocchi di npx hardhat node (mining.interval in hardhat.config.ts), per la stima in secondi. */
const SECONDI_PER_BLOCCO = 2;

/**
 * Blocchi che mancano prima che rivela sia accettata. La transazione finisce nel blocco dopo
 * quello attuale, e TagliaSicura la accetta da impegno.blocco + ATTESA_MINIMA.
 *
 * @param {{ bloccoImpegno: bigint, attesa: bigint }} dati Dati della taglia sicura.
 * @param {bigint} bloccoAttuale Ultimo blocco della catena.
 * @returns {bigint} 0 se si può già rivelare.
 */
function blocchiMancanti({ bloccoImpegno, attesa }, bloccoAttuale) {
  const mancanti = bloccoImpegno + attesa - (bloccoAttuale + 1n);
  return mancanti > 0n ? mancanti : 0n;
}

/**
 * Passo attuale del percorso di TagliaSicura, ricavato dai dati già letti.
 *
 * @param {{ vincitore: string, daRitirare: bigint, impegno: string }} dati Dati della taglia.
 * @returns {number} 0 Impegna, 1 Rivela, 2 Ritira, 3 tutto fatto.
 */
function passoSicura({ vincitore, daRitirare, impegno }) {
  if (vincitore !== ZeroAddress) {
    return daRitirare > 0n ? 2 : 3;
  }
  return impegno === "registrato" ? 1 : 0;
}

/**
 * Dati e pulsanti di una delle due taglie.
 *
 * @param {object} props
 * @param {import("ethers").Contract} props.taglia Contratto TagliaIngenua o TagliaSicura.
 * @param {boolean} props.sicura true per TagliaSicura (commit-reveal).
 * @param {string} props.indirizzo Indirizzo dell'utente connesso (forma checksum).
 * @param {import("ethers").JsonRpcSigner} props.signer Signer di MetaMask.
 * @param {object | null} props.stato Stato dell'ultima transazione di questa taglia.
 * @param {(stato: object) => void} props.setStato Funzione che aggiorna lo stato.
 * @param {boolean} props.inAttesa true se una transazione è in attesa in una qualsiasi delle due taglie.
 * @returns {JSX.Element}
 */
function SchedaTaglia({ taglia, sicura, indirizzo, signer, stato, setStato, inAttesa }) {
  // Dati letti dalla catena; null finché non sono arrivati.
  const [dati, setDati] = useState(null);
  const [errore, setErrore] = useState("");
  const [testo, setTesto] = useState("");
  // Ultimo blocco della catena: serve a TagliaSicura per sapere quando si può rivelare.
  const [bloccoAttuale, setBloccoAttuale] = useState(null);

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
        bloccoImpegno: sicura ? (await taglia.impegni(indirizzo)).blocco : null,
        attesa: sicura ? await taglia.ATTESA_MINIMA() : null,
      });
      setBloccoAttuale(BigInt(await signer.provider.getBlockNumber()));
    } catch (e) {
      setErrore(descriviErrore(e));
    }
  }

  useEffect(() => {
    aggiorna();
  }, []);

  // Mancano blocchi prima di poter rivelare: si rilegge il numero del blocco ogni secondo finché
  // non basta. Il nodo locale produce un blocco ogni 2 secondi anche senza transazioni.
  const attendeBlocchi =
    sicura && dati !== null && dati.impegno === "registrato" && bloccoAttuale !== null &&
    blocchiMancanti(dati, bloccoAttuale) > 0n;
  useEffect(() => {
    if (!attendeBlocchi) {
      return;
    }
    const timer = setInterval(async () => {
      try {
        setBloccoAttuale(BigInt(await signer.provider.getBlockNumber()));
      } catch {
        // Un errore di lettura passeggero: si riprova al giro dopo.
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [attendeBlocchi]);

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
    // Si simula sul blocco in attesa, cioè quello in cui finirà la transazione: TagliaSicura la accetta
    // solo da impegno.blocco + ATTESA_MINIMA. Senza blockTag si userebbe l'ultimo blocco, uno prima,
    // e la simulazione direbbe RivelazioneTroppoPresto anche quando la transazione vera passerebbe.
    await taglia.rivela.staticCall(parola, sale, { blockTag: "pending" });
    return taglia.rivela(parola, sale);
  }

  // PATTERN: Pull over Push (L7)
  /** Il vincitore va a prendersi il premio con una transazione separata. */
  async function ritira() {
    await taglia.ritira.staticCall();
    return taglia.ritira();
  }

  const { titolo, Icona, etichetta, tono, bordo, riquadro } = sicura ? ASPETTO_SICURA : ASPETTO_INGENUA;

  /** Disegna premio, vincitore, percorso e pulsanti. */
  function mostraDati() {
    const giaVinta = dati.vincitore !== ZeroAddress;
    const passo = sicura ? passoSicura(dati) : null;
    const mancanti = sicura && bloccoAttuale !== null ? blocchiMancanti(dati, bloccoAttuale) : 0n;

    return (
      <div className="space-y-5">
        <div className="rounded-xl border border-bordo bg-fondo p-5 text-center">
          <Etichetta tono={giaVinta ? "neutro" : "attenzione"}>{giaVinta ? "Vinta" : "In palio"}</Etichetta>
          <p className="mt-3 text-sm text-testo-tenue">
            {giaVinta ? "Taglia già vinta. Saldo rimasto nel contratto:" : "Premio in palio:"}
          </p>
          <p className="mt-1 font-titolo text-3xl font-bold">{formatEther(dati.saldo)} ETH</p>
          {giaVinta && (
            <p className="mt-2 text-xs text-testo-tenue">
              Il saldo resta nel contratto finché il vincitore non lo ritira.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Trophy className="size-4 shrink-0 text-oro" aria-hidden="true" />
          <span className="text-testo-tenue">Vincitore:</span>
          {giaVinta ? <Indirizzo valore={dati.vincitore} /> : "nessuno"}
          {dati.vincitore === indirizzo && <strong className="text-successo">(sei tu!)</strong>}
        </div>

        {/* Se ha vinto un altro il percorso non serve più. */}
        {sicura && (!giaVinta || dati.vincitore === indirizzo) && (
          <Passaggi passi={["Impegna", "Rivela", "Ritira"]} attuale={passo} />
        )}

        {!giaVinta && (
          <div className="space-y-4">
            <label className="block text-sm text-testo-tenue">
              Parola (testo, oppure 32 byte in esadecimale):
              <input
                value={testo}
                onChange={(evento) => setTesto(evento.target.value)}
                className="mt-1.5 block w-full font-mono text-base"
              />
            </label>
            {sicura ? (
              <>
                {mancanti > 0n ? (
                  <p className="text-sm">
                    {TESTI_IMPEGNO.inAttesa} ancora {mancanti.toString()} (circa{" "}
                    {(Number(mancanti) * SECONDI_PER_BLOCCO).toString()} secondi sul nodo locale).
                  </p>
                ) : (
                  <p className="text-sm">{TESTI_IMPEGNO[dati.impegno]}</p>
                )}
                {/* Il pulsante del passo attuale è quello in evidenza. */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <Pulsante
                    variante={passo === 0 ? "primario" : "secondario"}
                    icona={Lock}
                    onClick={() => esegui(impegna)}
                    disabled={inAttesa}
                  >
                    Impegna
                  </Pulsante>
                  <Pulsante
                    variante={passo === 1 ? "primario" : "secondario"}
                    icona={Eye}
                    onClick={() => esegui(rivela)}
                    disabled={inAttesa || dati.impegno !== "registrato" || mancanti > 0n}
                  >
                    Rivela
                  </Pulsante>
                </div>
                <Messaggio tono="info">
                  Impegna invia solo un hash della parola del campo. Rivela usa la parola e il sale salvati in questo
                  browser con l'ultimo impegno, e si può fare solo dopo {dati.attesa.toString()} blocchi
                  dall'impegno: chi si impegnasse dopo aver visto la tua parola arriverebbe tardi. Se hai sbagliato
                  parola, fai un impegno nuovo: sostituisce il precedente e fa ripartire l'attesa.
                </Messaggio>
              </>
            ) : (
              <>
                <Pulsante icona={Send} onClick={() => esegui(rispondi)} disabled={inAttesa} className="w-full">
                  Rispondi
                </Pulsante>
                <Messaggio tono="attenzione">
                  Attenzione: la parola viaggia in chiaro nella transazione. Un bot può copiarla e arrivare prima di te.
                </Messaggio>
              </>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-bordo pt-4">
          <p className="text-sm">
            <span className="text-testo-tenue">Puoi ritirare:</span> {formatEther(dati.daRitirare)} ETH
          </p>
          <Pulsante
            variante={dati.daRitirare > 0n ? "primario" : "secondario"}
            icona={HandCoins}
            onClick={() => esegui(ritira)}
            disabled={inAttesa || dati.daRitirare === 0n}
          >
            Ritira
          </Pulsante>
        </div>
      </div>
    );
  }

  return (
    <Scheda className={`h-full ${bordo}`}>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <span className={`rounded-xl border p-3 ${riquadro}`}>
          <Icona className="size-7" aria-hidden="true" />
        </span>
        <div className="flex-1">
          <h2 className="mb-1.5 font-bold">{titolo}</h2>
          <Etichetta tono={tono}>{etichetta}</Etichetta>
        </div>
        <Pulsante variante="secondario" icona={RefreshCw} onClick={aggiorna}>
          Aggiorna
        </Pulsante>
      </div>
      <div className="space-y-5">
        {errore && <Messaggio tono="errore">{errore}</Messaggio>}
        {dati === null && !errore && (
          <div role="status" aria-label="Lettura della taglia…">
            <Scheletro className="h-72" />
          </div>
        )}
        {dati !== null && mostraDati()}
        <StatoTransazione stato={stato} />
      </div>
    </Scheda>
  );
}

/**
 * Pagina Taglia: la taglia ingenua (rispondi) e quella sicura (impegna e poi rivela),
 * una accanto all'altra; in entrambe il vincitore ritira il premio.
 *
 * @param {object} props Le stesse per tutte le pagine, passate da App.
 * @param {string} props.indirizzo Indirizzo dell'utente connesso (forma checksum).
 * @param {object} props.contratti
 *   Oggetti Contract restituiti da creaContratti (gauntlet, attestato, cassaforte, tagliaIngenua, tagliaSicura, livelli).
 * @param {import("ethers").JsonRpcSigner} props.signer Signer di MetaMask.
 * @returns {JSX.Element}
 */
export default function Taglia({ indirizzo, contratti, signer }) {
  // Ogni taglia ha lo stato della sua ultima transazione.
  const [statoIngenua, setStatoIngenua] = useState(null);
  const [statoSicura, setStatoSicura] = useState(null);
  // Una sola transazione alla volta: finché una è in attesa, i pulsanti che inviano sono
  // disattivati in entrambe le taglie. Per questo gli stati stanno qui e non nelle schede.
  const inAttesa = statoIngenua?.stato === "in attesa" || statoSicura?.stato === "in attesa";

  return (
    <section>
      <TitoloPagina
        titolo="Taglia"
        icona={Crosshair}
        sottotitolo="La stessa sfida con due contratti: nell'ingenua la parola viaggia in chiaro, nella sicura prima ti impegni e poi riveli."
      />
      <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <Comparsa>
          <SchedaTaglia
            taglia={contratti.tagliaIngenua}
            sicura={false}
            indirizzo={indirizzo}
            signer={signer}
            stato={statoIngenua}
            setStato={setStatoIngenua}
            inAttesa={inAttesa}
          />
        </Comparsa>
        <div aria-hidden="true" className="grid place-items-center">
          <span className="grid size-12 place-items-center rounded-full border border-viola/50 bg-superficie font-titolo text-sm font-bold text-ciano shadow-lg shadow-viola/20">
            VS
          </span>
        </div>
        <Comparsa ordine={1}>
          <SchedaTaglia
            taglia={contratti.tagliaSicura}
            sicura
            indirizzo={indirizzo}
            signer={signer}
            stato={statoSicura}
            setStato={setStatoSicura}
            inAttesa={inAttesa}
          />
        </Comparsa>
      </div>
    </section>
  );
}
