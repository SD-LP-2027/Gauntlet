import { useState } from "react";
import { chiediSfida, verificaFirma } from "../servizi/api.js";
import { connetti, passaAllaReteLocale, reteGiusta } from "../servizi/wallet.js";

/** Codice con cui MetaMask risponde quando l'utente rifiuta una richiesta. */
const CODICE_RIFIUTO_METAMASK = 4001;

/**
 * Messaggio di rete sbagliata, con il pulsante che chiede a MetaMask di
 * passare alla rete Hardhat locale. Lo usano Accedi e App (quando dopo una
 * ricarica la sessione è valida ma la rete è un'altra).
 *
 * @param {{ chainId: bigint }} props chainId: chain ID della rete attuale di MetaMask.
 * @returns {JSX.Element}
 */
export function AvvisoRete({ chainId }) {
  const [errore, setErrore] = useState("");

  async function cambiaRete() {
    setErrore("");
    try {
      // Se il cambio riesce, MetaMask emette chainChanged e App ricarica la pagina.
      await passaAllaReteLocale();
    } catch (e) {
      setErrore(e.code === CODICE_RIFIUTO_METAMASK ? "Hai rifiutato il cambio di rete in MetaMask." : e.message);
    }
  }

  return (
    <div className="errore">
      <p>
        {`Sei connesso alla rete sbagliata (chain ID ${chainId}). Gauntlet funziona solo sulla rete Hardhat locale (chain ID 31337).`}
      </p>
      <button onClick={cambiaRete}>Passa alla rete Hardhat locale</button>
      {errore && <p>{errore}</p>}
    </div>
  );
}

/**
 * Pagina Accedi: login senza password con MetaMask (challenge-response, L4).
 * 1. "Connetti MetaMask": collega l'account e controlla la rete.
 * 2. "Accedi firmando": chiede la sfida al backend, la fa firmare a MetaMask
 *    così com'è, invia la firma e salva il token di sessione.
 *
 * @param {{ onAccesso: (connessione: { provider: import("ethers").BrowserProvider, signer: import("ethers").JsonRpcSigner, indirizzo: string, chainId: bigint }) => void }} props
 *   onAccesso: funzione di App chiamata ad accesso riuscito, con la connessione a MetaMask.
 * @returns {JSX.Element}
 */
export default function Accedi({ onAccesso }) {
  // Connessione a MetaMask: null finché l'utente non ha premuto "Connetti MetaMask".
  const [connessione, setConnessione] = useState(null);
  const [errore, setErrore] = useState("");
  // true mentre si aspetta MetaMask o il backend: i pulsanti sono disattivati.
  const [occupato, setOccupato] = useState(false);

  async function collega() {
    setErrore("");
    setOccupato(true);
    try {
      setConnessione(await connetti());
    } catch (e) {
      setErrore(e.code === "ACTION_REJECTED" ? "Hai rifiutato la connessione in MetaMask." : (e.shortMessage ?? e.message));
    } finally {
      setOccupato(false);
    }
  }

  async function accedi() {
    setErrore("");
    setOccupato(true);
    try {
      const { indirizzo, signer } = connessione;
      // 1. Sfida: il backend genera un nonce e costruisce il messaggio.
      const { messaggio } = await chiediSfida(indirizzo);
      // 2. Risposta: MetaMask mostra il messaggio e lo firma con la chiave privata,
      //    che non esce mai da MetaMask. Il messaggio si firma così com'è.
      const firma = await signer.signMessage(messaggio);
      // 3. Verifica: il backend recupera l'indirizzo dalla firma e rilascia il token.
      await verificaFirma(indirizzo, firma);
      onAccesso(connessione);
    } catch (e) {
      // Il backend consuma il nonce a ogni tentativo: il prossimo clic chiede una sfida nuova.
      setErrore(e.code === "ACTION_REJECTED" ? "Hai rifiutato la firma in MetaMask." : (e.shortMessage ?? e.message));
    } finally {
      setOccupato(false);
    }
  }

  // Cosa mostrare in base al punto in cui si trova l'utente.
  let passo;
  if (connessione === null) {
    passo = (
      <button onClick={collega} disabled={occupato}>
        Connetti MetaMask
      </button>
    );
  } else if (!reteGiusta(connessione.chainId)) {
    passo = <AvvisoRete chainId={connessione.chainId} />;
  } else {
    passo = (
      <>
        <p>
          Account: <span className="indirizzo">{connessione.indirizzo}</span>
        </p>
        <button onClick={accedi} disabled={occupato}>
          Accedi firmando
        </button>
      </>
    );
  }

  return (
    <main className="contenuto">
      <h1>Gauntlet</h1>
      <h2>Accedi</h2>
      <p className="nota">
        Per accedere firmi con MetaMask un messaggio del server. La firma non costa nulla e non autorizza alcuna
        transazione.
      </p>
      {passo}
      {errore && <p className="errore">{errore}</p>}
    </main>
  );
}
