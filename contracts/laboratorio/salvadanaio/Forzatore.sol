// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title Forzatore (soluzione del livello 4)
/// @notice Forza degli ETH dentro un contratto che non li accetterebbe. Basta il deploy con 1 wei.
/// @dev selfdestruct accredita gli ETH al bersaglio senza eseguire il suo codice, quindi il
///      bersaglio non può rifiutarli. È chiamato nel costruttore, cioè nella stessa transazione
///      che crea il contratto: per questo anche dopo EIP-6780 non resta codice sulla catena.
contract Forzatore {
    /// @notice Invia al bersaglio tutti gli ETH ricevuti con il deploy.
    /// @param bersaglio Contratto a cui forzare gli ETH.
    constructor(address payable bersaglio) payable {
        // Il compilatore avvisa che selfdestruct è deprecato: è previsto, ed è l'unico avviso
        // ammesso nel progetto.
        selfdestruct(bersaglio);
    }
}
