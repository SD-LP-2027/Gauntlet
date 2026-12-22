/**
 * Trasforma l'errore di una transazione in un testo breve da mostrare.
 *
 * @param {any} errore Errore lanciato da ethers o da MetaMask.
 * @returns {string} "Transazione rifiutata in MetaMask." se l'utente ha rifiutato;
 *   il nome dell'errore personalizzato (per esempio "LivelloNonAttivo") se ethers
 *   l'ha decodificato con l'ABI; altrimenti il messaggio di ethers.
 */
export function descriviErrore(errore) {
  if (errore.code === "ACTION_REJECTED") {
    return "Transazione rifiutata in MetaMask.";
  }
  if (errore.revert?.name) {
    return errore.revert.name;
  }
  return errore.shortMessage ?? errore.message;
}

/**
 * Esegue una transazione e comunica a ogni passo il suo stato, da passare
 * al componente StatoTransazione.
 *
 * Attenzione: ethers decodifica il nome dell'errore personalizzato solo in una
 * simulazione (staticCall), non quando invia la transazione. Per questo dentro
 * invia si simula prima la chiamata (gratis, senza MetaMask) e poi la si invia.
 *
 * @example
 * // Issue13/Issue14, in una pagina:
 * const [stato, setStato] = useState(null);
 *
 * async function consegna(istanza) {
 *   await eseguiTransazione(async () => {
 *     // 1. Simulazione: se fallirebbe, l'errore ha il nome (per esempio "IstanzaNonTua").
 *     await contratti.gauntlet.consegna.staticCall(istanza);
 *     // 2. Invio vero: MetaMask chiede la conferma.
 *     return contratti.gauntlet.consegna(istanza);
 *   }, setStato);
 * }
 *
 * // Nel JSX:
 * // <button onClick={() => consegna(indirizzoIstanza)}>Consegna</button>
 * // <StatoTransazione stato={stato} />
 *
 * @param {() => Promise<import("ethers").ContractTransactionResponse>} invia Funzione che invia la transazione e la restituisce.
 * @param {(stato: { stato: string, hash?: string, errore?: string }) => void} aggiorna Funzione che riceve lo stato (di solito il setter di useState).
 * @returns {Promise<void>}
 */
export async function eseguiTransazione(invia, aggiorna) {
  try {
    aggiorna({ stato: "in attesa" });
    const tx = await invia();
    aggiorna({ stato: "in attesa", hash: tx.hash });
    await tx.wait();
    aggiorna({ stato: "confermata", hash: tx.hash });
  } catch (e) {
    aggiorna({ stato: "errore", errore: descriviErrore(e) });
  }
}

/**
 * Componente comune che mostra lo stato di una transazione:
 * in attesa, confermata (con l'hash) oppure errore (con il nome dell'errore).
 *
 * @param {{ stato: { stato: "in attesa" | "confermata" | "errore", hash?: string, errore?: string } | null }} props
 *   stato: l'ultimo valore passato ad aggiorna da eseguiTransazione; null se non c'è nessuna transazione.
 * @returns {JSX.Element | null}
 */
export default function StatoTransazione({ stato }) {
  if (!stato) {
    return null;
  }
  if (stato.stato === "in attesa") {
    return <p className="transazione transazione-attesa">In attesa di conferma…</p>;
  }
  if (stato.stato === "confermata") {
    return (
      <p className="transazione transazione-confermata">
        Confermata: <span className="hash">{stato.hash}</span>
      </p>
    );
  }
  return <p className="transazione transazione-errore">Errore: {stato.errore}</p>;
}
