import { formatUnits, WebSocketProvider } from "ethers";
import type { Signer, TransactionResponse } from "ethers";

import { abbrevia } from "./comune-taglia.js";

// Bot didattico di front-running. Non capisce la parola segreta e non la verifica: vede una
// transazione in attesa diretta a una taglia, ne copia i dati e paga una commissione più alta.
// Lavora solo sul nodo Hardhat locale, con un account di prova già sbloccato.

const NODO_LOCALE = "ws://127.0.0.1:8545";
const MOLTIPLICATORE = 10n;

/**
 * Invia dall'account del bot una copia della transazione, con commissioni 10 volte più alte.
 *
 * @param bot account che invia la copia
 * @param originale transazione da copiare
 * @returns la transazione inviata dal bot
 */
export async function copiaTransazione(
  bot: Signer,
  originale: TransactionResponse,
): Promise<TransactionResponse> {
  const { to, data, gasLimit, maxPriorityFeePerGas, maxFeePerGas } = originale;
  if (maxPriorityFeePerGas === null || maxFeePerGas === null) {
    throw new Error(`La transazione ${originale.hash} non ha le commissioni EIP-1559: non so copiarla.`);
  }
  return bot.sendTransaction({
    to,
    data,
    // Copiato e non stimato: la stima simula la transazione, e la rivela copiata farebbe revert.
    // La stima darebbe errore e la transazione del bot non partirebbe nemmeno.
    gasLimit,
    // Tutte e due: maxFeePerGas è il tetto totale, quindi limita anche la mancia a chi produce
    // il blocco (maxPriorityFeePerGas), che non può superarlo.
    maxPriorityFeePerGas: maxPriorityFeePerGas * MOLTIPLICATORE,
    maxFeePerGas: maxFeePerGas * MOLTIPLICATORE,
  });
}

/**
 * Avvia il bot: ascolta le transazioni in attesa e copia quelle dirette alle taglie.
 *
 * @param indirizziTaglie indirizzi dei contratti da sorvegliare
 * @returns un oggetto con ferma(), che chiude la connessione: senza, lo script non terminerebbe
 */
export async function avviaBot(indirizziTaglie: string[]) {
  const provider = new WebSocketProvider(NODO_LOCALE);
  const bot = await provider.getSigner(9);
  const indirizzoBot = bot.address.toLowerCase();
  const taglie = indirizziTaglie.map((indirizzo) => indirizzo.toLowerCase());

  await provider.on("pending", async (hash: string) => {
    try {
      // L'evento dà solo l'hash: il contenuto si chiede al nodo.
      const tx = await provider.getTransaction(hash);
      if (tx === null || tx.to === null) return;
      if (!taglie.includes(tx.to.toLowerCase())) return;
      // Senza questo controllo il bot copierebbe le proprie copie all'infinito.
      if (tx.from.toLowerCase() === indirizzoBot) return;

      console.log(`  [BOT] Vedo in attesa ${abbrevia(hash)}, inviata da ${abbrevia(tx.from)}.`);
      const copia = await copiaTransazione(bot, tx);
      console.log(`  [BOT] Copio gli stessi dati in ${abbrevia(copia.hash)} e pago di più:`);
      console.log(
        `  [BOT] ${formatUnits(copia.maxPriorityFeePerGas ?? 0n, "gwei")} gwei contro ` +
          `${formatUnits(tx.maxPriorityFeePerGas ?? 0n, "gwei")} gwei di commissione.`,
      );
    } catch (errore) {
      console.error("  [BOT] Errore:", errore);
    }
  });

  return { ferma: () => provider.destroy() };
}
