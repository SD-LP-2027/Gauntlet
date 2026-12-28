import type { HardhatEthers } from "@nomicfoundation/hardhat-ethers/types";

import { leggiParolaSegreta } from "./laboratorio/leggi-storage.js";

/**
 * Intervallo tra un blocco e l'altro di npx hardhat node, in millisecondi: deve restare uguale a
 * mining.interval della rete "node" in hardhat.config.ts. Le demo cambiano il mining e alla fine lo
 * rimettono a questo valore, così il nodo continua a produrre blocchi da solo.
 */
export const INTERVALLO_NODO_MS = 2000;

/** Accorcia un hash o un indirizzo, così si legge bene a schermo. */
export function abbrevia(esadecimale: string): string {
  return `${esadecimale.slice(0, 6)}…${esadecimale.slice(-4)}`;
}

/**
 * Prepara la demo: deploy della Cassaforte e delle due taglie, parola, sale e impegno dello studente.
 *
 * @param ethers connessione alla rete della demo (la passa chi chiama)
 * @returns contratti, account, valori e commissioni che servono ai due scenari
 */
export async function preparaTaglie(ethers: HardhatEthers) {
  // Account della sezione 11 di docs/interfacce.md: n. 0 docente, n. 1 studente, n. 9 bot.
  const account = await ethers.getSigners();
  const [docente, studente] = account;
  const bot = account[9];

  const premio = { value: ethers.parseEther("1") };
  const cassaforte = await ethers.deployContract(
    "Cassaforte",
    [ethers.encodeBytes32String("apriti sesamo")],
    docente,
  );
  await cassaforte.waitForDeployment();
  const ingenua = await ethers.deployContract("TagliaIngenua", [cassaforte], { ...premio, signer: docente });
  await ingenua.waitForDeployment();
  const sicura = await ethers.deployContract("TagliaSicura", [cassaforte], { ...premio, signer: docente });
  await sicura.waitForDeployment();

  // Lo studente risolve la sfida leggendo lo storage della Cassaforte.
  const parola = await leggiParolaSegreta(ethers, await cassaforte.getAddress());

  // PATTERN: Commit-Reveal (L7)
  // Il sale casuale nasconde la parola; l'indirizzo lega l'impegno allo studente.
  const sale = ethers.hexlify(ethers.randomBytes(32));
  const impegno = ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(
      ["bytes32", "bytes32", "address"],
      [parola, sale, studente.address],
    ),
  );

  // Commissioni fisse: quelle suggerite dal nodo dipendono dai blocchi precedenti, quindi quelle
  // del bot le farebbero crescere a ogni passo. Così il confronto è sempre 1 gwei contro 10 gwei.
  const commissioni = {
    maxPriorityFeePerGas: ethers.parseUnits("1", "gwei"),
    maxFeePerGas: ethers.parseUnits("10", "gwei"),
  };

  return { ingenua, sicura, studente, bot, parola, sale, impegno, commissioni };
}

/** Stampa le transazioni dell'ultimo blocco, nell'ordine in cui sono state eseguite. */
export async function stampaBlocco(ethers: HardhatEthers, indirizzoBot: string): Promise<void> {
  const blocco = await ethers.provider.getBlock("latest");
  if (blocco === null) throw new Error("Il nodo non ha restituito l'ultimo blocco.");

  console.log(`\n  Blocco ${blocco.number}:`);
  for (const [posizione, hash] of blocco.transactions.entries()) {
    const ricevuta = await ethers.provider.getTransactionReceipt(hash);
    if (ricevuta === null) throw new Error(`Manca la ricevuta della transazione ${hash}.`);
    const mittente = ricevuta.from === indirizzoBot ? "BOT" : "STUDENTE";
    // status: 1 = riuscita, 0 = revert.
    const esito = ricevuta.status === 1 ? "riuscita" : "FALLITA";
    console.log(`    posizione ${posizione}: ${mittente} ${abbrevia(hash)} → ${esito}`);
  }
}

/**
 * Dice perché una chiamata fallisce. La ricevuta contiene solo l'esito, non il motivo: per
 * saperlo si ripete la chiamata con staticCall, che la simula senza inviare una transazione.
 *
 * @param chiamata staticCall che deve fallire
 * @returns il nome dell'errore personalizzato, o tutto il messaggio se il nome non c'è
 */
export async function motivoRevert(chiamata: Promise<unknown>): Promise<string> {
  try {
    await chiamata;
  } catch (errore) {
    const testo = errore instanceof Error ? errore.message : String(errore);
    // Sulla rete localhost il nome è nel testo: reverted with custom error 'TagliaGiaVinta()'.
    return testo.match(/custom error '(\w+)\(/)?.[1] ?? testo;
  }
  throw new Error("La chiamata doveva fallire, invece è riuscita.");
}

/** Legge il vincitore dal contratto e interrompe la demo con un errore se non è quello atteso. */
export async function controllaVincitore(
  taglia: { vincitore(): Promise<string> },
  atteso: string,
  nomeAtteso: string,
): Promise<void> {
  const vincitore = await taglia.vincitore();
  if (vincitore !== atteso) {
    throw new Error(`Esito inatteso: doveva vincere ${nomeAtteso}, ma vincitore() è ${vincitore}.`);
  }
  console.log(`  Vincitore scritto nel contratto: ${nomeAtteso} (${abbrevia(vincitore)})`);
}

/** Stampa chi ha vinto ciascuna taglia e quanto può ritirare, leggendo tutto dalla catena. */
export async function stampaRiepilogo(
  ethers: HardhatEthers,
  { ingenua, sicura, bot }: Awaited<ReturnType<typeof preparaTaglie>>,
): Promise<void> {
  console.log("\n=== RIEPILOGO ===");
  for (const [nome, taglia] of [["TagliaIngenua", ingenua], ["TagliaSicura", sicura]] as const) {
    const vincitore = await taglia.vincitore();
    const importo = ethers.formatEther(await taglia.daRitirare(vincitore));
    const chi = vincitore === bot.address ? "BOT" : "STUDENTE";
    console.log(`  ${nome}: vince ${chi}, che può ritirare ${importo} ETH`);
  }
}
