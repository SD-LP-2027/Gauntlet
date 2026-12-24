import { network } from "hardhat";

import { abbrevia } from "./comune-taglia.js";
import { deployContratti } from "./deploy-contratti.js";
import { riusaFirma } from "./laboratorio/riusa-firma.js";

/**
 * Demo completa di Gauntlet da terminale: deploy, i quattro livelli attaccati e consegnati dallo
 * studente, poi la taglia con il bot di front-running. Va dall'inizio alla fine senza chiedere nulla.
 *
 * Si lancia con: npm run demo (serve un nodo appena avviato con npm run node in un altro terminale).
 *
 * La demo controlla quello che racconta: se un attacco non riesce, si ferma con un errore.
 * Usa solo gli account di prova di Hardhat, quindi funziona solo in locale.
 */

// Durata di ogni pausa, per dare a chi guarda il tempo di leggere.
const PAUSA_MS = 3000;

const inizio = Date.now();
const { ethers, networkName } = await network.create();

// Il bot della taglia si collega al nodo con un WebSocket: la rete in memoria non basta.
if (networkName !== "localhost") {
  throw new Error(
    `La demo si fa solo sulla rete "localhost", non su "${networkName}": avvia il nodo con npm run node e usa npm run demo.`,
  );
}

const COSTO_ISTANZA = ethers.parseEther("0.001");
const IMPORTO_ATTACCO = ethers.parseEther("0.0001"); // deposito nel Caveau e puntata della Lotteria

// Account della sezione 11 di docs/interfacce.md: n. 0 docente, n. 1 studente.
const [docente, studente] = await ethers.getSigners();
if ((await ethers.provider.getTransactionCount(docente.address)) !== 0) {
  console.warn(
    "Attenzione: nodo già usato, l'account n. 0 ha già fatto transazioni. La demo continua, ma gli " +
      "indirizzi saranno diversi da quelli di un nodo nuovo.",
  );
}

console.log("\n=== DEPLOY ===");
// Su un nodo nuovo gli indirizzi sono quelli già presenti nel repository: dopo la demo il frontend
// funziona sullo stesso nodo senza rifare il deploy.
const contratti = await deployContratti(ethers);
const { gauntlet, attestato } = contratti;
const daStudente = gauntlet.connect(studente);
console.log(`  Gauntlet: ${await gauntlet.getAddress()}`);
console.log(`  Livelli registrati: ${await gauntlet.numeroLivelli()}`);
// Nei contratti non c'è una registrazione: lo studente è semplicemente l'account n. 1.
console.log(`  Studente: ${studente.address}`);
await pausa();

// I livelli in ordine di id: la posizione nell'array è l'id con cui Gauntlet li ha registrati.
// Ogni attacco aspetta la conferma delle sue transazioni.
const livelli = [
  {
    fabbrica: contratti.fabbricaCaveau,
    nomeAttacco: "reentrancy",
    spiegazione: "Il ladro rientra in preleva prima che il suo saldo sia azzerato.",
    attacca: async (istanza: string) => {
      const ladro = await ethers.deployContract("LadroCaveau", [istanza], studente);
      await ladro.waitForDeployment();
      const tx = await ladro.attacca({ value: IMPORTO_ATTACCO });
      await tx.wait();
    },
  },
  {
    fabbrica: contratti.fabbricaLotteria,
    nomeAttacco: "casualità prevedibile",
    spiegazione: "Il ladro calcola il numero estratto e lo gioca nella stessa transazione.",
    attacca: async (istanza: string) => {
      const ladro = await ethers.deployContract("LadroLotteria", [], studente);
      await ladro.waitForDeployment();
      const tx = await ladro.attacca(istanza, { value: IMPORTO_ATTACCO });
      await tx.wait();
    },
  },
  {
    fabbrica: contratti.fabbricaBuono,
    nomeAttacco: "riuso della firma",
    notaPrima: "Il saldo parte da 0.0009: il buono è già stato riscattato una volta.",
    spiegazione: "La firma si legge da un evento e il contratto non segna i buoni già usati.",
    attacca: async (istanza: string) => {
      console.log(`  Firma riusata ${await riusaFirma(ethers, istanza)} volte.`);
    },
  },
  {
    fabbrica: contratti.fabbricaSalvadanaio,
    nomeAttacco: "ETH forzati",
    spiegazione: "Un selfdestruct manda 1 wei al Salvadanaio, che non può rifiutarlo.",
    notaDopo: "Il saldo non va a 0: basta 1 wei di troppo per rompere il Salvadanaio.",
    attacca: async (istanza: string) => {
      // L'attacco avviene nel costruttore: basta il deploy con 1 wei.
      const forzatore = await ethers.deployContract("Forzatore", [istanza], { signer: studente, value: 1n });
      await forzatore.waitForDeployment();
    },
  },
];

for (const [id, livello] of livelli.entries()) {
  const { fabbrica } = livello;
  const nome = await fabbrica.nome();
  console.log(`\n=== LIVELLO ${id + 1}: ${nome} (${livello.nomeAttacco}) ===`);

  // staticCall simula la chiamata senza inviare la transazione e restituisce l'indirizzo che verrà
  // creato: una transazione vera non dà a chi la invia il valore di ritorno della funzione.
  const istanza = await daStudente.creaIstanza.staticCall(id, { value: COSTO_ISTANZA });
  const txCrea = await daStudente.creaIstanza(id, { value: COSTO_ISTANZA });
  await txCrea.wait();
  console.log(`  Istanza creata: ${abbrevia(istanza)}`);

  const risoltaPrima = await fabbrica.verifica(istanza, studente.address);
  await stampaStato("Prima", istanza, risoltaPrima);
  if (risoltaPrima) throw new Error(`${nome}: l'istanza risulta risolta prima dell'attacco.`);
  if (livello.notaPrima) console.log(`  ${livello.notaPrima}`);
  await pausa();

  console.log(`  Attacco: ${livello.spiegazione}`);
  await livello.attacca(istanza);

  const risoltaDopo = await fabbrica.verifica(istanza, studente.address);
  await stampaStato("Dopo", istanza, risoltaDopo);
  if (!risoltaDopo) throw new Error(`${nome}: l'attacco non è riuscito, l'istanza non è risolta.`);
  if (livello.notaDopo) console.log(`  ${livello.notaDopo}`);
  await pausa();

  const txConsegna = await daStudente.consegna(istanza);
  await txConsegna.wait();
  // Una consegna fallita non fa revert: si guarda l'attestato, dove 0 vuol dire "nessuno".
  const tokenId = await attestato.attestatoDi(studente.address, id);
  if (tokenId === 0n) throw new Error(`${nome}: la consegna non ha dato l'attestato.`);
  console.log(`  Consegna: ${await gauntlet.punteggio(studente.address)} punti totali, attestato n. ${tokenId}`);
  await pausa();
}

const punti = await gauntlet.punteggio(studente.address);
const numeroAttestati = await attestato.balanceOf(studente.address);
if (punti !== 400n || numeroAttestati !== 4n) {
  throw new Error(`Esito inatteso: ${punti} punti e ${numeroAttestati} attestati invece di 400 e 4.`);
}
console.log("\n=== LIVELLI COMPLETATI ===");
console.log(`  Lo studente ha ${punti} punti e ${numeroAttestati} attestati.`);

// demo-taglia.ts esegue la demo appena viene importato: con un import in cima al file la taglia
// partirebbe prima di tutto il resto. L'import dinamico la fa partire qui, e await ne aspetta la fine.
// Quel file fa un deploy suo di Cassaforte e taglie: è voluto, così le due taglie create da
// deployContratti restano intatte per la parte nel browser.
await import("./demo-taglia.js");

console.log(`\nDemo finita in ${Math.round((Date.now() - inizio) / 1000)} secondi.`);

/** Ferma la demo per PAUSA_MS millisecondi. */
async function pausa(): Promise<void> {
  await new Promise((risolvi) => setTimeout(risolvi, PAUSA_MS));
}

/**
 * Stampa in una riga il saldo di un'istanza, letto dalla catena, e il risultato di verifica.
 *
 * @param momento "Prima" o "Dopo" l'attacco
 * @param istanza indirizzo dell'istanza
 * @param risolta risultato di verifica
 */
async function stampaStato(momento: string, istanza: string, risolta: boolean): Promise<void> {
  const saldo = ethers.formatEther(await ethers.provider.getBalance(istanza));
  console.log(`  ${momento}: saldo ${saldo} ETH, verifica = ${risolta}`);
}
