import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { Indirizzo } from "./ui.jsx";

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
 * in attesa, confermata (con l'hash, abbreviato e copiabile) oppure errore (con il nome dell'errore).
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
    return (
      <div className="flex items-center gap-2 rounded-xl border border-attenzione/30 bg-attenzione/5 px-4 py-2.5 text-sm">
        <Loader2 className="size-4 shrink-0 text-attenzione motion-safe:animate-spin" aria-hidden="true" />
        In attesa di conferma…
      </div>
    );
  }
  if (stato.stato === "confermata") {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-successo/30 bg-successo/5 px-4 py-2 text-sm">
        <CheckCircle2 className="size-4 shrink-0 text-successo" aria-hidden="true" />
        Confermata: <Indirizzo valore={stato.hash} />
      </div>
    );
  }
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-xl border border-errore/40 bg-errore/10 px-4 py-2.5 text-sm"
    >
      <XCircle className="mt-0.5 size-4 shrink-0 text-errore" aria-hidden="true" />
      <span className="min-w-0 wrap-break-word">Errore: {stato.errore}</span>
    </div>
  );
}
