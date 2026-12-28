import { LogIn, PenLine, RefreshCw, Wallet } from "lucide-react";
import { motion, useIsPresent, useReducedMotion } from "motion/react";
import { useState } from "react";
import SfondoCatena, { GrigliaSfondo } from "../componenti/SfondoCatena.jsx";
import { Comparsa, Indirizzo, Messaggio, Passaggi, Pulsante, Scheda } from "../componenti/ui.jsx";
import { chiediSfida, verificaFirma } from "../servizi/api.js";
import { connetti, passaAllaReteLocale, reteGiusta } from "../servizi/wallet.js";

/** Codice con cui MetaMask risponde quando l'utente rifiuta una richiesta. */
const CODICE_RIFIUTO_METAMASK = 4001;

/** Testo sotto la scena, solo quando l'utente deve fare qualcosa in MetaMask. */
const TESTI_FASE = {
  attesa: "Conferma in MetaMask…",
  firma: "Firma il messaggio in MetaMask…",
};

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
    <Messaggio tono="attenzione">
      <p>
        {`Sei connesso alla rete sbagliata (chain ID ${chainId}). Gauntlet funziona solo sulla rete Hardhat locale (chain ID 31337).`}
      </p>
      <Pulsante variante="secondario" icona={RefreshCw} onClick={cambiaRete} className="mt-3">
        Passa alla rete Hardhat locale
      </Pulsante>
      {errore && <p className="mt-3 text-errore">{errore}</p>}
    </Messaggio>
  );
}

/**
 * Pagina Accedi: login senza password con MetaMask (challenge-response, L4).
 * 1. "Connetti MetaMask": collega l'account e controlla la rete.
 * 2. "Accedi firmando": chiede la sfida al backend, la fa firmare a MetaMask
 *    così com'è, invia la firma e salva il token di sessione.
 * La scena animata segue questi passi; quando App toglie la pagina, AnimatePresence
 * la tiene ancora per meno di un secondo e la scena mostra la catena completata.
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
  // false durante l'animazione di uscita, cioè solo ad accesso riuscito.
  const presente = useIsPresent();
  const fermo = useReducedMotion();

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

  // Fase della scena e passo attuale, ricavati dallo stato qui sopra.
  const collegato = connessione !== null && reteGiusta(connessione.chainId);
  let fase = collegato ? "connesso" : "riposo";
  if (!presente) {
    fase = "riuscito";
  } else if (occupato) {
    fase = connessione === null ? "attesa" : "firma";
  }
  let passoAttuale = collegato ? 1 : 0;
  if (!presente) {
    passoAttuale = 3;
  }

  // Cosa mostrare in base al punto in cui si trova l'utente.
  let passo;
  if (connessione === null) {
    passo = (
      <Pulsante icona={Wallet} onClick={collega} caricamento={occupato} grande className="w-full">
        Connetti MetaMask
      </Pulsante>
    );
  } else if (!reteGiusta(connessione.chainId)) {
    passo = <AvvisoRete chainId={connessione.chainId} />;
  } else {
    passo = (
      <Comparsa className="space-y-4">
        <div className="rounded-xl border border-bordo bg-fondo px-4 py-3 text-sm">
          <span className="text-testo-tenue">Account: </span>
          <Indirizzo valore={connessione.indirizzo} completo />
        </div>
        <Pulsante icona={PenLine} onClick={accedi} caricamento={occupato} grande className="w-full">
          Accedi firmando
        </Pulsante>
      </Comparsa>
    );
  }

  return (
    <motion.main
      className={`fixed inset-0 z-20 overflow-y-auto bg-fondo ${presente ? "" : "pointer-events-none"}`}
      // Prima si completa la catena (0.5 s), poi la pagina svanisce: 0.8 s in tutto.
      exit={{ opacity: 0, transition: { duration: 0.3, delay: fermo ? 0 : 0.5 } }}
    >
      <GrigliaSfondo />
      <div className="relative mx-auto grid min-h-full max-w-6xl items-center gap-8 px-4 py-8 lg:grid-cols-2 lg:gap-16">
        <div className="text-center">
          <SfondoCatena fase={fase} errore={errore !== ""} />
          <h1 className="mt-2 text-3xl font-bold tracking-widest sm:text-4xl">GAUNTLET</h1>
          <p className="mt-1 text-testo-tenue">Learn · Hack · Defend</p>
          {/* Altezza fissa: quando il testo compare, la pagina non si sposta. */}
          <p role="status" className="mt-3 h-6 font-medium text-ciano">
            {TESTI_FASE[fase]}
          </p>
        </div>

        <Comparsa ordine={2} className="mx-auto w-full max-w-md">
          <Scheda titolo="Accedi" icona={LogIn}>
            <div className="space-y-5">
              <Passaggi passi={["Connetti", "Firma", "Entra"]} attuale={passoAttuale} />
              <p className="text-sm text-testo-tenue">
                Per accedere firmi con MetaMask un messaggio del server. La firma non costa nulla e non autorizza alcuna
                transazione.
              </p>
              {passo}
              {errore && <Messaggio tono="errore">{errore}</Messaggio>}
            </div>
          </Scheda>
        </Comparsa>
      </div>
    </motion.main>
  );
}
