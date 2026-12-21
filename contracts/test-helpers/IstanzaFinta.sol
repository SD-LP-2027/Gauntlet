// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title Istanza finta
/// @notice Istanza creata dal LivelloFinto. Serve solo nei test di Gauntlet:
///         il test decide se l'istanza è risolta chiamando imposta().
contract IstanzaFinta {
    /// @notice true se l'istanza è da considerare risolta.
    bool public risolta;

    /// @notice Imposta se l'istanza è risolta. Chiunque può chiamarla: serve solo nei test.
    /// @param r Nuovo valore di `risolta`.
    function imposta(bool r) external {
        risolta = r;
    }
}
