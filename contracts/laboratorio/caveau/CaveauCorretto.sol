// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title Caveau corretto
/// @notice Versione corretta del livello 1: stesse funzioni ed eventi di Caveau, ma l'attacco di
///         LadroCaveau fallisce.
/// @dev Le difese sono due. L'azzeramento del saldo prima dell'invio basterebbe già contro questo
///      attacco; nonReentrant è una difesa in più, che blocca ogni rientro in preleva.
contract CaveauCorretto is ReentrancyGuard {
    /// @notice ETH depositati da ogni indirizzo.
    mapping(address => uint256) public saldi;

    /// @notice Emesso a ogni deposito.
    /// @param chi Chi ha depositato.
    /// @param importo Importo depositato in wei.
    event Deposito(address indexed chi, uint256 importo);

    /// @notice Emesso a ogni prelievo.
    /// @param chi Chi ha prelevato.
    /// @param importo Importo prelevato in wei.
    event Prelievo(address indexed chi, uint256 importo);

    /// @notice Chi chiama non ha un saldo da prelevare.
    error NienteDaPrelevare();

    /// @notice Il destinatario non ha accettato gli ETH.
    error InvioFallito();

    /// @notice Aggiunge msg.value al saldo di chi chiama. Può chiamarla chiunque.
    function deposita() external payable {
        saldi[msg.sender] += msg.value;
        emit Deposito(msg.sender, msg.value);
    }

    // PATTERN: Checks-Effects-Interactions (L7)
    /// @notice Invia a chi chiama tutto il suo saldo. Serve un saldo maggiore di 0.
    /// @dev Checks-Effects-Interactions è l'ordine delle tre parti; Guard Check è il solo
    ///      controllo iniziale, che da solo non fermerebbe il rientro.
    function preleva() external nonReentrant {
        // 1. Checks
        // PATTERN: Guard Check (L7)
        uint256 importo = saldi[msg.sender];
        if (importo == 0) revert NienteDaPrelevare();

        // 2. Effects: chi rientrasse da qui in poi troverebbe il saldo già a 0.
        saldi[msg.sender] = 0;
        emit Prelievo(msg.sender, importo);

        // 3. Interactions: l'invio arriva per ultimo.
        (bool ok, ) = msg.sender.call{value: importo}("");
        if (!ok) revert InvioFallito();
    }
}
