import { useEffect, useState } from "react";
import { Contract, formatEther } from "ethers";
import StatoTransazione, { eseguiTransazione } from "../componenti/StatoTransazione.jsx";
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
      <li key={istanza.indirizzo}>
        <p>
          <span className="indirizzo">{istanza.indirizzo}</span> – {istanza.consegnata ? "consegnata" : "da consegnare"}
        </p>
        {!istanza.consegnata && (
          <button onClick={() => consegna(livello, istanza.indirizzo)} disabled={inAttesa(istanza.indirizzo)}>
            Consegna
          </button>
        )}
        <StatoTransazione stato={transazioni[istanza.indirizzo]} />
        {esito && <p className={esito.riuscita ? "" : "errore"}>{esito.testo}</p>}
      </li>
    );
  }

  /** Disegna un livello con la sua sfida e le istanze dello studente. */
  function mostraLivello(livello) {
    const chiave = `crea-${livello.id}`;
    return (
      <article key={livello.id}>
        <h3>{livello.nome}</h3>
        <p>
          {`${livello.punti} punti · costo di un'istanza: ${formatEther(livello.costo)} ETH`}
          {livello.risolto && <strong> · Risolto</strong>}
        </p>
        {livello.sfida.split("\n\n").map((paragrafo) => (
          <p key={paragrafo}>{paragrafo}</p>
        ))}
        <button onClick={() => creaIstanza(livello)} disabled={!livello.attivo || inAttesa(chiave)}>
          Crea istanza
        </button>
        {!livello.attivo && <span> Livello disattivato</span>}
        <StatoTransazione stato={transazioni[chiave]} />
        {livello.istanze.length > 0 && (
          <>
            <h4>Le tue istanze</h4>
            <ul>{livello.istanze.map((istanza) => mostraIstanza(livello, istanza))}</ul>
          </>
        )}
      </article>
    );
  }

  return (
    <section>
      <h2>Sfide</h2>
      <p className="nota">
        Crea l'istanza, attaccala con Hardhat o Remix usando il tuo account, poi premi Consegna.
      </p>
      {errore && <p className="errore">{errore}</p>}
      {livelli === null && !errore && <p>Caricamento delle sfide…</p>}
      {livelli !== null && livelli.map(mostraLivello)}
    </section>
  );
}
