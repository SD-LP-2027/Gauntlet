import { network } from "hardhat";

import { avviaBot } from "./bot-frontrunner.js";
import {
  INTERVALLO_NODO_MS,
  controllaVincitore,
  motivoRevert,
  preparaTaglie,
  stampaBlocco,
  stampaRiepilogo,
} from "./comune-taglia.js";

const { ethers } = await network.create();

/** Aspetta il prossimo blocco (al massimo 20 secondi), leggendo il numero ogni 100 ms. */
async function aspettaBlocco(): Promise<void> {
  const iniziale = await ethers.provider.getBlockNumber();
  for (let tentativo = 0; tentativo < 200; tentativo++) {
    await new Promise((risolvi) => setTimeout(risolvi, 100));
    if ((await ethers.provider.getBlockNumber()) > iniziale) return;
  }
  throw new Error("Nessun nuovo blocco in 20 secondi: riavvia il nodo e riprova.");
}

console.log("\n=== PREPARAZIONE ===");
const taglie = await preparaTaglie(ethers);
const { ingenua, sicura, studente, bot, parola, sale, impegno, commissioni } = taglie;
console.log("  Due taglie da 1 ETH: vince chi conosce la parola segreta della Cassaforte.");
console.log("  Lo studente ha già trovato la parola. Il bot non la conosce.");

const botAttivo = await avviaBot([await ingenua.getAddress(), await sicura.getAddress()]);
try {
  // Un blocco ogni 4 secondi: nel frattempo le transazioni restano in attesa, visibili a tutti.
  await ethers.provider.send("evm_setAutomine", [false]);
  await ethers.provider.send("evm_setIntervalMining", [4000]);
  console.log("  Il bot è in ascolto. Il nodo produce un blocco ogni 4 secondi.");

  // Ogni invio parte subito dopo un blocco nuovo: il bot ha quasi 4 secondi per copiarlo.
  await aspettaBlocco();

  console.log("\n=== SCENARIO 1: TagliaIngenua ===");
  console.log("  Lo studente invia rispondi(parola): la parola è in chiaro nella transazione.");
  await ingenua.connect(studente).rispondi(parola, commissioni);
  await aspettaBlocco();
  await stampaBlocco(ethers, bot.address);
  await controllaVincitore(ingenua, bot.address, "BOT");
  console.log(`  Lo studente fallisce con: ${await motivoRevert(ingenua.connect(studente).rispondi.staticCall(parola))}`);
  console.log("  Il bot ha pagato di più, è passato davanti e ha preso il premio.");

  console.log("\n=== SCENARIO 2: TagliaSicura (commit-reveal) ===");
  console.log("  Passo 1. Lo studente invia impegna(hash): la parola non si vede.");
  await sicura.connect(studente).impegna(impegno, commissioni);
  await aspettaBlocco();
  await stampaBlocco(ethers, bot.address);
  console.log("  L'hash contiene l'indirizzo dello studente: a nome del bot non serve a niente.");

  // rivela è accettata solo da impegno.blocco + ATTESA_MINIMA: si invia subito dopo il blocco
  // precedente, così finisce proprio nel primo blocco valido.
  const attesa = await sicura.ATTESA_MINIMA();
  const [, bloccoImpegno] = await sicura.impegni(studente.address);
  console.log(`  Lo studente aspetta ${attesa} blocchi prima di rivelare (ATTESA_MINIMA).`);
  while (BigInt(await ethers.provider.getBlockNumber()) < bloccoImpegno + attesa - 1n) {
    await aspettaBlocco();
  }

  console.log("\n  Passo 2. Lo studente invia rivela(parola, sale): ora la parola è in chiaro.");
  await sicura.connect(studente).rivela(parola, sale, commissioni);
  await aspettaBlocco();
  await stampaBlocco(ethers, bot.address);
  await controllaVincitore(sicura, studente.address, "STUDENTE");
  console.log(`  Il bot fallisce con: ${await motivoRevert(sicura.connect(bot).rivela.staticCall(parola, sale))}`);
  console.log("  Il commit-reveal non impedisce il sorpasso: lo rende inutile, a meno che la rivela resti in attesa per 3 blocchi o più.");

  await stampaRiepilogo(ethers, taglie);
} finally {
  // Il nodo torna come prima, anche se la demo si è fermata con un errore.
  await ethers.provider.send("evm_setIntervalMining", [INTERVALLO_NODO_MS]);
  await ethers.provider.send("evm_setAutomine", [true]);
  await botAttivo.ferma();
}
