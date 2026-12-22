import { Contract } from "ethers";
import { CHAIN_ID_LOCALE } from "./wallet.js";

// Indirizzi e ABI generati da npm run deploy:local (da non modificare a mano).
// Vite legge da solo i file JSON importati.
import indirizzi from "../contratti/indirizzi.json";
import abiAttestato from "../contratti/abi/Attestato.json";
import abiCassaforte from "../contratti/abi/Cassaforte.json";
import abiFabbricaBuono from "../contratti/abi/FabbricaBuono.json";
import abiFabbricaCaveau from "../contratti/abi/FabbricaCaveau.json";
import abiFabbricaLotteria from "../contratti/abi/FabbricaLotteria.json";
import abiFabbricaSalvadanaio from "../contratti/abi/FabbricaSalvadanaio.json";
import abiGauntlet from "../contratti/abi/Gauntlet.json";
import abiTagliaIngenua from "../contratti/abi/TagliaIngenua.json";
import abiTagliaSicura from "../contratti/abi/TagliaSicura.json";

/** Per ogni slug di livello, l'ABI della sua fabbrica (scritta a mano). */
const ABI_FABBRICHE = {
  caveau: abiFabbricaCaveau,
  lotteria: abiFabbricaLotteria,
  buono: abiFabbricaBuono,
  salvadanaio: abiFabbricaSalvadanaio,
};

/**
 * Crea gli oggetti Contract di ethers per tutti i contratti di Gauntlet,
 * collegati al signer: con questi si leggono i dati e si inviano transazioni.
 * Prima controlla che indirizzi.json sia per la rete locale e che sul nodo
 * ci siano davvero i contratti.
 *
 * @param {import("ethers").JsonRpcSigner} signer Signer restituito da connetti().
 * @returns {Promise<{
 *   gauntlet: import("ethers").Contract,
 *   attestato: import("ethers").Contract,
 *   cassaforte: import("ethers").Contract,
 *   tagliaIngenua: import("ethers").Contract,
 *   tagliaSicura: import("ethers").Contract,
 *   livelli: { id: number, nome: string, slug: string, fabbrica: import("ethers").Contract }[]
 * }>} I contratti. In livelli, fabbrica è il Contract della fabbrica del livello
 *   (il suo indirizzo resta in fabbrica.target).
 * @throws {Error} Se indirizzi.json non è per la chain ID 31337 o se sul nodo non ci sono i contratti.
 */
export async function creaContratti(signer) {
  if (BigInt(indirizzi.chainId) !== CHAIN_ID_LOCALE) {
    throw new Error(
      `indirizzi.json è per la chain ID ${indirizzi.chainId}, non per la rete Hardhat locale (31337): lancia npm run deploy:local.`,
    );
  }

  // Se il nodo è stato riavviato senza deploy, a quell'indirizzo non c'è codice.
  const codice = await signer.provider.getCode(indirizzi.gauntlet);
  if (codice === "0x") {
    throw new Error(
      "Contratti non trovati sul nodo: avvia un nodo nuovo con npx hardhat node e lancia npm run deploy:local.",
    );
  }

  const livelli = indirizzi.livelli.map((livello) => {
    const abi = ABI_FABBRICHE[livello.slug];
    if (abi === undefined) {
      throw new Error(`Livello sconosciuto in indirizzi.json: ${livello.slug}.`);
    }
    return { ...livello, fabbrica: new Contract(livello.fabbrica, abi, signer) };
  });

  return {
    gauntlet: new Contract(indirizzi.gauntlet, abiGauntlet, signer),
    attestato: new Contract(indirizzi.attestato, abiAttestato, signer),
    cassaforte: new Contract(indirizzi.cassaforte, abiCassaforte, signer),
    tagliaIngenua: new Contract(indirizzi.tagliaIngenua, abiTagliaIngenua, signer),
    tagliaSicura: new Contract(indirizzi.tagliaSicura, abiTagliaSicura, signer),
    livelli,
  };
}
