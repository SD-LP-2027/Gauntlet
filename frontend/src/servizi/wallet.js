import { BrowserProvider } from "ethers";

/** Chain ID della rete Hardhat locale (31337), come BigInt perché ethers 6 restituisce così il chainId. */
export const CHAIN_ID_LOCALE = 31337n;

/** Lo stesso chain ID in esadecimale (31337 = 0x7a69), come lo vuole MetaMask. */
const CHAIN_ID_LOCALE_ESADECIMALE = "0x7a69";

/** Codice con cui MetaMask risponde quando la rete chiesta non è tra le sue. */
const CODICE_RETE_SCONOSCIUTA = 4902;

/**
 * Si collega a MetaMask e restituisce gli oggetti per parlare con la blockchain.
 * La prima volta MetaMask chiede all'utente quale account collegare al sito.
 *
 * @returns {Promise<{ provider: import("ethers").BrowserProvider, signer: import("ethers").JsonRpcSigner, indirizzo: string, chainId: bigint }>}
 *   provider per leggere, signer per firmare e inviare transazioni,
 *   indirizzo dell'account scelto (in forma checksum) e chainId della rete attuale.
 * @throws {Error} Se MetaMask non è installato o se l'utente rifiuta la connessione.
 */
export async function connetti() {
  // MetaMask, se installato, aggiunge alla pagina l'oggetto window.ethereum.
  if (!window.ethereum) {
    throw new Error("MetaMask non è installato: installa l'estensione e ricarica la pagina.");
  }
  const provider = new BrowserProvider(window.ethereum);
  await provider.send("eth_requestAccounts", []);
  const signer = await provider.getSigner();
  const indirizzo = await signer.getAddress();
  const chainId = (await provider.getNetwork()).chainId;
  return { provider, signer, indirizzo, chainId };
}

/**
 * Dice se il chainId è quello della rete Hardhat locale.
 *
 * @param {bigint} chainId Chain ID restituito da connetti().
 * @returns {boolean} true solo per la rete Hardhat locale (31337).
 */
export function reteGiusta(chainId) {
  return chainId === CHAIN_ID_LOCALE;
}

/**
 * Chiede a MetaMask di passare alla rete Hardhat locale; se MetaMask non la
 * conosce ancora, chiede di aggiungerla. Dopo il cambio MetaMask emette
 * l'evento chainChanged e App ricarica la pagina.
 *
 * @returns {Promise<void>}
 * @throws {Error} Se l'utente rifiuta il cambio o l'aggiunta della rete.
 */
export async function passaAllaReteLocale() {
  try {
    await window.ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: CHAIN_ID_LOCALE_ESADECIMALE }],
    });
  } catch (errore) {
    if (errore.code !== CODICE_RETE_SCONOSCIUTA) {
      throw errore;
    }
    await window.ethereum.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: CHAIN_ID_LOCALE_ESADECIMALE,
          chainName: "Hardhat locale",
          rpcUrls: ["http://127.0.0.1:8545"],
          nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
        },
      ],
    });
  }
}
