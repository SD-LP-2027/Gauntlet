import type { HardhatEthers } from "@nomicfoundation/hardhat-ethers/types";
import { encodeBytes32String, parseEther } from "ethers";

// La parola segreta è in chiaro di proposito: è un progetto didattico su rete locale, e la parola
// si legge comunque dallo storage della Cassaforte (scripts/laboratorio/leggi-storage.ts).
// In un progetto vero un segreto non va mai scritto nel codice.
const PAROLA_SEGRETA = encodeBytes32String("apriti sesamo");

const IMPORTO_BUONO = parseEther("0.0001");
const PREMIO_TAGLIA = parseEther("1");

/**
 * Fa il deploy di tutti i contratti di Gauntlet e registra i quattro livelli.
 *
 * Il deploy è deterministico: l'indirizzo di un contratto dipende solo da chi fa il deploy e dal
 * suo nonce (quante transazioni ha già inviato). Su un nodo nuovo l'account n. 0 parte da nonce 0
 * e qui l'ordine è fisso, quindi gli indirizzi sono sempre gli stessi. Per questo ogni transazione
 * aspetta la conferma della precedente e non ci sono Promise.all, date o valori casuali.
 *
 * `ethers` arriva da chi chiama: una connessione creata qui, sulla rete in memoria, sarebbe
 * un'altra catena. La funzione non scrive file e non stampa nulla.
 *
 * @param ethers connessione alla rete su cui fare il deploy
 * @returns i nove contratti, collegati all'account n. 0 (il docente)
 */
export async function deployContratti(ethers: HardhatEthers) {
  // Account della sezione 11 di docs/interfacce.md.
  const account = await ethers.getSigners();
  const docente = account[0];
  const destinatario = account[8];

  // 1-2. Attestato e Gauntlet, che ne riceve l'indirizzo.
  const attestato = await ethers.deployContract("Attestato", [], docente);
  await attestato.waitForDeployment();
  const gauntlet = await ethers.deployContract("Gauntlet", [attestato], docente);
  await gauntlet.waitForDeployment();

  // 3. Gauntlet deve poter coniare gli attestati: senza questo ruolo la prima consegna riuscita
  // farebbe revert dentro attestato.conia.
  const txRuolo = await attestato.grantRole(await attestato.CONIATORE(), gauntlet);
  await txRuolo.wait();

  // 4. Le quattro fabbriche.
  const fabbricaCaveau = await ethers.deployContract("FabbricaCaveau", [gauntlet], docente);
  await fabbricaCaveau.waitForDeployment();
  const fabbricaLotteria = await ethers.deployContract("FabbricaLotteria", [gauntlet], docente);
  await fabbricaLotteria.waitForDeployment();

  // Il docente firma il buono fuori dalla catena: la firma non è una transazione e non usa il nonce.
  const hashBuono = ethers.solidityPackedKeccak256(
    ["address", "uint256"],
    [destinatario.address, IMPORTO_BUONO],
  );
  const firma = await docente.signMessage(ethers.getBytes(hashBuono));
  const fabbricaBuono = await ethers.deployContract(
    "FabbricaBuono",
    [gauntlet, docente.address, destinatario.address, IMPORTO_BUONO, firma],
    docente,
  );
  await fabbricaBuono.waitForDeployment();
  const fabbricaSalvadanaio = await ethers.deployContract("FabbricaSalvadanaio", [gauntlet], docente);
  await fabbricaSalvadanaio.waitForDeployment();

  // 5. L'id di un livello è la sua posizione di registrazione: Caveau 0, Lotteria 1, Buono 2,
  // Salvadanaio 3.
  for (const fabbrica of [fabbricaCaveau, fabbricaLotteria, fabbricaBuono, fabbricaSalvadanaio]) {
    const txLivello = await gauntlet.registraLivello(fabbrica);
    await txLivello.wait();
  }

  // 6. La Cassaforte e le due Taglie, ognuna con il suo premio.
  const cassaforte = await ethers.deployContract("Cassaforte", [PAROLA_SEGRETA], docente);
  await cassaforte.waitForDeployment();
  const tagliaIngenua = await ethers.deployContract("TagliaIngenua", [cassaforte], {
    signer: docente,
    value: PREMIO_TAGLIA,
  });
  await tagliaIngenua.waitForDeployment();
  const tagliaSicura = await ethers.deployContract("TagliaSicura", [cassaforte], {
    signer: docente,
    value: PREMIO_TAGLIA,
  });
  await tagliaSicura.waitForDeployment();

  // 7. Per ultimo il docente rinuncia al ruolo di amministratore di Attestato: da qui in poi nessuno
  // può più dare CONIATORE ad altri, quindi solo Gauntlet conia, e solo dopo una consegna riuscita.
  // È l'ultima transazione apposta: messa prima, sposterebbe gli indirizzi di tutti i contratti
  // successivi (dipendono dal numero di transazioni del docente) e indirizzi.json cambierebbe.
  const txRinuncia = await attestato.renounceRole(await attestato.DEFAULT_ADMIN_ROLE(), docente.address);
  await txRinuncia.wait();

  return {
    attestato,
    gauntlet,
    fabbricaCaveau,
    fabbricaLotteria,
    fabbricaBuono,
    fabbricaSalvadanaio,
    cassaforte,
    tagliaIngenua,
    tagliaSicura,
  };
}
