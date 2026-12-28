import { CheckCircle2, ChevronDown, ChevronUp, Hammer, Plus, Send, Swords, Target } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { Contract, formatEther } from "ethers";
import StatoTransazione, { eseguiTransazione } from "../componenti/StatoTransazione.jsx";
import {
  BarraAvanzamento,
  Comparsa,
  Etichetta,
  IconaLivello,
  Indirizzo,
  Messaggio,
  Pulsante,
  Scheda,
  Scheletro,
  StatoVuoto,
  TitoloPagina,
  VULNERABILITA_LIVELLI,
} from "../componenti/ui.jsx";
import { descrizioneDi } from "../livelli/descrizioni.js";

/**
 * Le sole funzioni della fabbrica che servono alla pagina. Ogni fabbrica le ha (sezione 3 di
 * docs/interfacce.md), quindi vanno bene anche per un livello registrato dopo il deploy.
 */
const ABI_FABBRICA = [
  "function nome() view returns (string)",
  "function punti() view returns (uint256)",
  "function COSTO_ISTANZA() view returns (uint256)",
];

/** Testo da mostrare al posto del nome dell'errore personalizzato del contratto. */
const MESSAGGI_ERRORI = {
  LivelloInesistente: "Questo livello non esiste.",
  LivelloNonAttivo: "Il docente ha disattivato questo livello.",
  IstanzaSconosciuta: "Questa istanza non è stata creata da Gauntlet.",
  IstanzaNonTua: "Questa istanza appartiene a un altro studente.",
  IstanzaGiaConsegnata: "Hai già consegnato questa istanza: creane una nuova.",
  EnforcedPause: "Gauntlet è in pausa: riprova più tardi.",
  ImportoErrato: "Importo errato per creare l'istanza.",
};

/** I tre passi di una sfida, mostrati in cima alla pagina. */
const PASSI = [
  { Icona: Plus, titolo: "Crea", testo: "Crea l'istanza del livello: è solo tua." },
  { Icona: Hammer, titolo: "Attacca", testo: "Attaccala con Hardhat o Remix usando il tuo account." },
  { Icona: Send, titolo: "Consegna", testo: "Poi premi Consegna: Gauntlet controlla se è risolta." },
];

/** Quante istanze si vedono prima di premere "Mostra tutte". */
const ISTANZE_VISIBILI = 3;

/** Coriandoli della festa: 16 punti che partono dal centro della scheda in tutte le direzioni. */
const COLORI_CORIANDOLI = ["bg-viola", "bg-ciano", "bg-successo", "bg-oro"];
const CORIANDOLI = Array.from({ length: 16 }, (_, numero) => {
  const angolo = (numero * Math.PI) / 8;
  return {
    numero,
    x: Math.cos(angolo) * (numero % 2 === 0 ? 220 : 150),
    y: Math.sin(angolo) * (numero % 2 === 0 ? 220 : 150),
    colore: COLORI_CORIANDOLI[numero % COLORI_CORIANDOLI.length],
  };
});

/**
 * Piccola festa sopra la scheda del livello, una volta sola, dopo una consegna riuscita.
 *
 * @returns {JSX.Element | null} null se il sistema chiede movimento ridotto.
 */
function Festa() {
  const fermo = useReducedMotion();
  if (fermo) {
    return null;
  }
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
      <motion.div
        className="absolute inset-0 rounded-2xl border-2 border-successo"
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, 1, 0], scale: [1, 1.03, 1] }}
        transition={{ duration: 1.2 }}
      />
      {CORIANDOLI.map(({ numero, x, y, colore }) => (
        <motion.span
          key={numero}
          className={`absolute size-2.5 rounded-sm ${colore}`}
          initial={{ x: 0, y: 0, opacity: 1, rotate: 0 }}
          animate={{ x, y, opacity: 0, rotate: 200 }}
          transition={{ duration: 1.2, ease: "easeOut" }}
        />
      ))}
    </div>
  );
}

/**
 * Sostituisce il nome tecnico dell'errore con un messaggio chiaro. Gli altri stati, e gli
 * errori che non sono nella mappa, restano come sono.
 *
 * @param {{ stato: string, hash?: string, errore?: string }} stato Stato ricevuto da eseguiTransazione.
 * @returns {{ stato: string, hash?: string, errore?: string }} Lo stato da dare a StatoTransazione.
 */
function traduciErrore(stato) {
  if (stato.stato !== "errore") {
    return stato;
  }
  return { ...stato, errore: MESSAGGI_ERRORI[stato.errore] ?? stato.errore };
}

/**
 * Legge dalla blockchain i livelli e, per ognuno, le istanze dello studente.
 *
 * @param {string} indirizzo Indirizzo dello studente.
 * @param {object} contratti Contratti restituiti da creaContratti.
 * @param {import("ethers").JsonRpcSigner} signer Signer di MetaMask.
 * @returns {Promise<object[]>} Un oggetto per livello: { id, nome, punti, costo, attivo, risolto,
 *   sfida, istanze }, dove istanze è [{ indirizzo, consegnata }] dalla più recente.
 */
async function leggiLivelli(indirizzo, contratti, signer) {
  const { gauntlet } = contratti;

  const livelli = [];
  const numero = await gauntlet.numeroLivelli();
  for (let id = 0; id < numero; id++) {
    const [indirizzoFabbrica, attivo] = await gauntlet.livelli(id);
    const fabbrica = new Contract(indirizzoFabbrica, ABI_FABBRICA, signer);
    // Lo slug non è sulla blockchain: si trova in indirizzi.json, cercando la stessa fabbrica.
    const conosciuto = contratti.livelli.find(
      (livello) => livello.fabbrica.target.toLowerCase() === indirizzoFabbrica.toLowerCase(),
    );
    livelli.push({
      id,
      nome: await fabbrica.nome(),
      punti: await fabbrica.punti(),
      costo: await fabbrica.COSTO_ISTANZA(),
      attivo,
      risolto: await gauntlet.risolto(indirizzo, id),
      sfida: descrizioneDi(conosciuto?.slug).sfida,
      istanze: [],
    });
  }

  // Gauntlet non ha un elenco delle istanze di uno studente: si ricava dagli eventi, dal blocco 0.
  const eventi = await gauntlet.queryFilter(gauntlet.filters.IstanzaCreata(indirizzo), 0);
  for (const evento of eventi) {
    const { idLivello, istanza } = evento.args;
    const { consegnata } = await gauntlet.istanze(istanza);
    // Gli eventi arrivano dal più vecchio: unshift mette in testa il più recente.
    livelli[Number(idLivello)].istanze.unshift({ indirizzo: istanza, consegnata });
  }
  return livelli;
}

/**
 * Pagina Sfide: elenco dei livelli letto da Gauntlet, creazione delle istanze,
 * consegna ed esito. L'attacco si fa fuori dal browser, con Hardhat o Remix.
 *
 * @param {object} props Le stesse per tutte le pagine, passate da App.
 * @param {string} props.indirizzo Indirizzo dell'utente connesso (forma checksum).
 * @param {object} props.contratti
 *   Oggetti Contract restituiti da creaContratti (gauntlet, attestato, cassaforte, tagliaIngenua, tagliaSicura, livelli).
 * @param {import("ethers").JsonRpcSigner} props.signer Signer di MetaMask.
 * @returns {JSX.Element}
 */
export default function Sfide({ indirizzo, contratti, signer }) {
  const { gauntlet } = contratti;
  // Livelli con le loro istanze; null finché la prima lettura non è finita.
  const [livelli, setLivelli] = useState(null);
  const [errore, setErrore] = useState("");
  // Stato dell'ultima transazione di ogni pulsante. Chiave: "crea-<id>" oppure l'indirizzo dell'istanza.
  const [transazioni, setTransazioni] = useState({});
  // Esito dell'ultima consegna di ogni istanza: { riuscita, testo }. Chiave: l'indirizzo dell'istanza.
  const [esiti, setEsiti] = useState({});
  // Livelli di cui si vedono tutte le istanze e non solo le prime 3. Chiave: l'id del livello.
  const [aperti, setAperti] = useState({});

  /** Legge (o rilegge) tutti i dati della pagina. */
  async function carica() {
    try {
      setLivelli(await leggiLivelli(indirizzo, contratti, signer));
      setErrore("");
    } catch (e) {
      setErrore(`Lettura delle sfide non riuscita: ${e.shortMessage ?? e.message}`);
    }
  }

  // Prima lettura, all'apertura della pagina.
  useEffect(() => {
    carica();
  }, []);

  /**
   * Esegue una transazione e ne mostra lo stato accanto al suo pulsante.
   *
   * @param {string} chiave Chiave in transazioni.
   * @param {() => Promise<import("ethers").ContractTransactionResponse>} invia Simula e poi invia la transazione.
   * @returns {Promise<boolean>} true se la transazione è stata confermata.
   */
  async function esegui(chiave, invia) {
    let confermata = false;
    await eseguiTransazione(invia, (stato) => {
      confermata = stato.stato === "confermata";
      setTransazioni((precedenti) => ({ ...precedenti, [chiave]: traduciErrore(stato) }));
    });
    return confermata;
  }

  /** Crea un'istanza del livello pagando COSTO_ISTANZA. */
  async function creaIstanza(livello) {
    const pagamento = { value: livello.costo };
    const confermata = await esegui(`crea-${livello.id}`, async () => {
      // Simulazione gratuita: se fallirebbe, qui si conosce il nome dell'errore.
      await gauntlet.creaIstanza.staticCall(livello.id, pagamento);
      return gauntlet.creaIstanza(livello.id, pagamento);
    });
    if (confermata) {
      await carica();
    }
  }

  /** Consegna un'istanza a Gauntlet e mostra se l'attacco è riuscito. */
  async function consegna(livello, istanza) {
    // Toglie l'esito del tentativo precedente.
    setEsiti((precedenti) => ({ ...precedenti, [istanza]: undefined }));

    let riuscita = false;
    let giaRisolto = false;
    const confermata = await esegui(istanza, async () => {
      giaRisolto = await gauntlet.risolto(indirizzo, livello.id);
      // Una transazione non restituisce valori: true o false si legge dalla simulazione.
      riuscita = await gauntlet.consegna.staticCall(istanza);
      // Si invia anche se è false: il tentativo resta registrato con l'evento ConsegnaFallita.
      return gauntlet.consegna(istanza);
    });
    if (!confermata) {
      return;
    }

    let testo;
    if (!riuscita) {
      testo =
        "Consegna non riuscita: l'istanza non risulta ancora risolta. Attaccala con i tuoi strumenti (Hardhat o Remix) e consegnala di nuovo.";
    } else if (giaRisolto) {
      testo = "Istanza risolta, ma avevi già risolto questo livello: nessun punto né attestato in più.";
    } else {
      testo = `Livello risolto! Hai guadagnato ${livello.punti} punti e l'attestato. Lo trovi nel Profilo.`;
    }
    setEsiti((precedenti) => ({ ...precedenti, [istanza]: { riuscita, testo } }));
    await carica();
  }

  /** true mentre la transazione con quella chiave aspetta MetaMask o la conferma. */
  function inAttesa(chiave) {
    return transazioni[chiave]?.stato === "in attesa";
  }

  /** Disegna un'istanza: indirizzo, stato, pulsante Consegna ed esito. */
  function mostraIstanza(livello, istanza) {
    const esito = esiti[istanza.indirizzo];
    return (
      <li key={istanza.indirizzo} className="space-y-3 rounded-xl border border-bordo bg-superficie p-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-2">
            <Indirizzo valore={istanza.indirizzo} completo />
            <div>
              <Etichetta tono={istanza.consegnata ? "successo" : "attenzione"}>
                {istanza.consegnata ? "consegnata" : "da consegnare"}
              </Etichetta>
            </div>
          </div>
          {!istanza.consegnata && (
            <Pulsante
              variante="secondario"
              icona={Send}
              onClick={() => consegna(livello, istanza.indirizzo)}
              caricamento={inAttesa(istanza.indirizzo)}
            >
              Consegna
            </Pulsante>
          )}
        </div>
        <StatoTransazione stato={transazioni[istanza.indirizzo]} />
        {esito && <Messaggio tono={esito.riuscita ? "successo" : "errore"}>{esito.testo}</Messaggio>}
      </li>
    );
  }

  /** Disegna l'area "Le tue istanze" di un livello: le prime 3, o tutte se lo studente lo chiede. */
  function mostraIstanze(livello) {
    const aperto = aperti[livello.id] === true;
    const visibili = aperto ? livello.istanze : livello.istanze.slice(0, ISTANZE_VISIBILI);
    return (
      <div className="mt-5 rounded-xl border border-bordo bg-fondo/60 p-4">
        <h3 className="mb-3 text-sm font-semibold">Le tue istanze</h3>
        <ul className="space-y-3">{visibili.map((istanza) => mostraIstanza(livello, istanza))}</ul>
        {livello.istanze.length > ISTANZE_VISIBILI && (
          <Pulsante
            variante="secondario"
            icona={aperto ? ChevronUp : ChevronDown}
            onClick={() => setAperti((precedenti) => ({ ...precedenti, [livello.id]: !aperto }))}
            className="mt-3 w-full"
          >
            {aperto ? "Mostra meno" : `Mostra tutte (${livello.istanze.length})`}
          </Pulsante>
        )}
      </div>
    );
  }

  /** Disegna un livello con la sua sfida e le istanze dello studente. */
  function mostraLivello(livello, posizione) {
    const chiave = `crea-${livello.id}`;
    // Slug per icona e vulnerabilità; undefined per un livello registrato dopo il deploy.
    const slug = contratti.livelli.find(({ id }) => id === livello.id)?.slug;
    // Cambia a ogni consegna riuscita: come key fa ripartire la festa.
    const riuscite = livello.istanze.filter((istanza) => esiti[istanza.indirizzo]?.riuscita).length;
    return (
      <Comparsa key={livello.id} ordine={posizione + 2} className="relative">
        {riuscite > 0 && <Festa key={riuscite} />}
        <Scheda className={livello.risolto ? "ring-1 ring-successo/50 hover:shadow-successo/15" : ""}>
          <div className="flex items-start gap-4">
            <IconaLivello slug={slug} grande />
            <div className="min-w-0 flex-1">
              <h2 className="flex items-center gap-2 text-lg font-bold">
                {livello.nome}
                {livello.risolto && <CheckCircle2 className="size-5 shrink-0 text-successo" aria-hidden="true" />}
              </h2>
              <div className="mt-2 flex flex-wrap gap-2">
                <Etichetta tono="info">{`${livello.punti} punti`}</Etichetta>
                <Etichetta>{`costo di un'istanza: ${formatEther(livello.costo)} ETH`}</Etichetta>
                {livello.risolto && <Etichetta tono="successo">Risolto</Etichetta>}
                {!livello.risolto && livello.attivo && <Etichetta tono="attenzione">Da risolvere</Etichetta>}
                {!livello.attivo && <Etichetta tono="errore">Disattivato</Etichetta>}
              </div>
            </div>
          </div>

          {/* La vulnerabilità svela quasi la soluzione: si mostra solo a livello risolto. */}
          {livello.risolto && VULNERABILITA_LIVELLI[slug] && (
            <p className="mt-4 text-sm text-successo">Vulnerabilità: {VULNERABILITA_LIVELLI[slug]}</p>
          )}

          <div className="my-5 space-y-4 leading-relaxed">
            {livello.sfida.split("\n\n").map((paragrafo) =>
              paragrafo.includes("Obiettivo:") ? (
                <div key={paragrafo} className="flex gap-3 rounded-xl border border-viola/40 bg-viola/10 p-4">
                  <Target className="mt-1 size-5 shrink-0 text-ciano" aria-hidden="true" />
                  <p>{paragrafo}</p>
                </div>
              ) : (
                <p key={paragrafo}>{paragrafo}</p>
              ),
            )}
          </div>

          <Pulsante
            icona={Plus}
            onClick={() => creaIstanza(livello)}
            disabled={!livello.attivo}
            caricamento={inAttesa(chiave)}
            grande
            className="mb-3 w-full"
          >
            Crea istanza
          </Pulsante>
          <StatoTransazione stato={transazioni[chiave]} />
          {livello.istanze.length > 0 && mostraIstanze(livello)}
        </Scheda>
      </Comparsa>
    );
  }

  const numeroRisolti = livelli === null ? 0 : livelli.filter(({ risolto }) => risolto).length;

  return (
    <section className="space-y-6">
      <TitoloPagina titolo="Sfide" icona={Swords} />

      <Comparsa>
        <ol className="grid gap-4 sm:grid-cols-3">
          {PASSI.map(({ Icona, titolo, testo }, indice) => (
            <li key={titolo} className="flex items-start gap-3 rounded-2xl border border-bordo bg-superficie p-4">
              <span className="rounded-lg bg-viola/15 p-2 text-ciano">
                <Icona className="size-5" aria-hidden="true" />
              </span>
              <div>
                <p className="font-titolo text-sm font-bold">{`${indice + 1}. ${titolo}`}</p>
                <p className="mt-1 text-sm text-testo-tenue">{testo}</p>
              </div>
            </li>
          ))}
        </ol>
      </Comparsa>

      {errore && <Messaggio tono="errore">{errore}</Messaggio>}

      {livelli === null && !errore && (
        <div role="status" aria-label="Caricamento delle sfide…" className="space-y-6">
          <Scheletro className="h-20" />
          <div className="grid gap-6 xl:grid-cols-2">
            <Scheletro className="h-96" />
            <Scheletro className="h-96" />
          </div>
        </div>
      )}

      {livelli?.length === 0 && (
        <Scheda>
          <StatoVuoto icona={Swords}>Nessuna sfida: il docente non ha ancora registrato livelli.</StatoVuoto>
        </Scheda>
      )}
      {livelli?.length > 0 && (
        <>
          <Comparsa ordine={1}>
            <Scheda>
              <p className="mb-3 font-titolo font-bold">{`${numeroRisolti} di ${livelli.length} risolte`}</p>
              <BarraAvanzamento etichetta="Sfide risolte" valore={numeroRisolti} totale={livelli.length} />
            </Scheda>
          </Comparsa>
          {/* items-start: una scheda con molte istanze non allunga quella accanto. */}
          <div className="grid items-start gap-6 xl:grid-cols-2">{livelli.map(mostraLivello)}</div>
        </>
      )}
    </section>
  );
}
