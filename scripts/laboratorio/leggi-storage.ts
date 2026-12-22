import type { HardhatEthers } from "@nomicfoundation/hardhat-ethers/types";

/**
 * Soluzione della sfida della Cassaforte: legge la parola segreta direttamente dallo storage.
 *
 * `private` non vuol dire segreto. Vuol dire solo che gli altri contratti non possono leggere la
 * variabile e che il compilatore non crea una funzione per leggerla. Lo storage di un contratto
 * però è scritto sulla blockchain, che è pubblica: ogni nodo ne ha una copia e chiunque può
 * chiederne il contenuto, slot per slot, con la chiamata JSON-RPC eth_getStorageAt.
 * `parolaSegreta` è la prima e unica variabile di stato della Cassaforte, quindi sta nello slot 0.
 *
 * `ethers` arriva da chi chiama: una connessione creata qui, sulla rete in memoria, sarebbe
 * un'altra catena e non vedrebbe la Cassaforte.
 *
 * @param ethers connessione alla rete in cui si trova la Cassaforte
 * @param indirizzo indirizzo della Cassaforte
 * @returns il contenuto dello slot 0 (32 byte in esadecimale), cioè la parola segreta
 */
export async function leggiParolaSegreta(ethers: HardhatEthers, indirizzo: string): Promise<string> {
  // In ethers 6 getStorage chiama eth_getStorageAt.
  return ethers.provider.getStorage(indirizzo, 0);
}
