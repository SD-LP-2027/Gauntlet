import type { TransactionResponse } from "ethers";
import { network } from "hardhat";

import { copiaTransazione } from "./bot-frontrunner.js";
import {
  INTERVALLO_NODO_MS,
  abbrevia,
  controllaVincitore,
  motivoRevert,
  preparaTaglie,
  stampaBlocco,
  stampaRiepilogo,
} from "./comune-taglia.js";

// Piano B: stessi scenari senza ascoltare la mempool. Lo script consegna al bot la transazione
// dello studente e poi crea il blocco a mano.

const { ethers } = await network.create();

console.log("\n=== PREPARAZIONE (piano B, senza mempool) ===");
const taglie = await preparaTaglie(ethers);
const { ingenua, sicura, studente, bot, parola, sale, impegno, commissioni } = taglie;
console.log("  Due taglie da 1 ETH: vince chi conosce la parola segreta della Cassaforte.");
console.log("  Lo studente invia sempre per primo e paga 1 gwei. Il bot invia dopo e paga 10 gwei.");

/** Il bot copia la transazione dello studente, poi un solo blocco le contiene tutte e due. */
async function copiaEMina(originale: TransactionResponse): Promise<void> {
  const copia = await copiaTransazione(bot, originale);
  console.log(`  Il bot copia ${abbrevia(originale.hash)} in ${abbrevia(copia.hash)} e paga 10 volte tanto.`);
  await ethers.provider.send("evm_mine", []);
  await stampaBlocco(ethers, bot.address);
}

try {
  // Senza automine e senza blocchi a intervallo le transazioni restano in attesa fino a evm_mine.
  await ethers.provider.send("evm_setAutomine", [false]);
  await ethers.provider.send("evm_setIntervalMining", [0]);

  console.log("\n=== SCENARIO 1: TagliaIngenua ===");
  console.log("  Lo studente invia rispondi(parola): la parola è in chiaro nella transazione.");
  await copiaEMina(await ingenua.connect(studente).rispondi(parola, commissioni));
  await controllaVincitore(ingenua, bot.address, "BOT");
  console.log(`  Lo studente fallisce con: ${await motivoRevert(ingenua.connect(studente).rispondi.staticCall(parola))}`);
  console.log("  Conta la commissione, non l'ordine di arrivo.");

  console.log("\n=== SCENARIO 2: TagliaSicura (commit-reveal) ===");
  console.log("  Passo 1. Lo studente invia impegna(hash): la parola non si vede.");
  await copiaEMina(await sicura.connect(studente).impegna(impegno, commissioni));
  console.log("  L'hash contiene l'indirizzo dello studente: a nome del bot non serve a niente.");

  // rivela è accettata solo da impegno.blocco + ATTESA_MINIMA: si creano a mano i blocchi che mancano.
  const attesa = await sicura.ATTESA_MINIMA();
  console.log(`  Lo studente aspetta ${attesa} blocchi prima di rivelare (ATTESA_MINIMA).`);
  for (let blocco = 1n; blocco < attesa; blocco++) {
    await ethers.provider.send("evm_mine", []);
  }

  console.log("\n  Passo 2. Lo studente invia rivela(parola, sale): ora la parola è in chiaro.");
  await copiaEMina(await sicura.connect(studente).rivela(parola, sale, commissioni));
  await controllaVincitore(sicura, studente.address, "STUDENTE");
  console.log(`  Il bot fallisce con: ${await motivoRevert(sicura.connect(bot).rivela.staticCall(parola, sale))}`);
  console.log("  Il commit-reveal non impedisce il sorpasso: lo rende inutile, a meno che la rivela resti in attesa per 3 blocchi o più.");

  await stampaRiepilogo(ethers, taglie);
} finally {
  await ethers.provider.send("evm_setIntervalMining", [INTERVALLO_NODO_MS]);
  await ethers.provider.send("evm_setAutomine", [true]);
}
