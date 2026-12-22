// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title Cassaforte
/// @notice Sfida delle taglie: custodisce una parola segreta. Chi la conosce può rispondere a
///         TagliaIngenua e a TagliaSicura.
/// @dev La parola è dichiarata private, ma private vieta solo agli altri contratti di leggerla:
///      fuori dalla catena chiunque la legge dallo slot 0 con eth_getStorageAt
///      (scripts/laboratorio/leggi-storage.ts).
contract Cassaforte {
    // VULNERABILITÀ INTENZIONALE: dato privato leggibile dallo storage
    /// @dev Prima e unica variabile di stato: sta nello slot 0.
    bytes32 private parolaSegreta;

    /// @notice Salva la parola segreta.
    /// @param parola Parola segreta della sfida.
    constructor(bytes32 parola) {
        parolaSegreta = parola;
    }

    /// @notice Dice se una parola è quella segreta. Può chiamarla chiunque.
    /// @param parola Parola da controllare.
    /// @return true se parola è uguale alla parola segreta.
    function eGiusta(bytes32 parola) external view returns (bool) {
        return parola == parolaSegreta;
    }
}
