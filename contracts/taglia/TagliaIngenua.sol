// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

import {Cassaforte} from "./Cassaforte.sol";

/// @title Taglia ingenua
/// @notice Taglia sulla Cassaforte: il premio va al primo che invia la parola segreta con
///         rispondi; il vincitore lo ritira con ritira.
/// @dev Vulnerabile al front-running: la parola viaggia in chiaro nella transazione in attesa e
///      un bot può copiarla pagando una commissione più alta. La correzione è TagliaSicura.
contract TagliaIngenua is ReentrancyGuard {
    /// @notice Cassaforte di cui bisogna trovare la parola segreta.
    Cassaforte public immutable cassaforte;

    /// @notice Vincitore della taglia (address(0) finché nessuno ha vinto).
    address public vincitore;

    /// @notice Importo che ogni indirizzo può ritirare con ritira.
    mapping(address => uint256) public daRitirare;

    /// @notice Emesso quando qualcuno vince la taglia.
    /// @param vincitore Chi ha vinto.
    /// @param premio Premio in wei, da ritirare con ritira.
    event TagliaVinta(address indexed vincitore, uint256 premio);

    /// @notice Qualcuno ha già vinto la taglia.
    error TagliaGiaVinta();

    /// @notice La parola inviata non è quella della Cassaforte.
    error RispostaSbagliata();

    /// @notice Chi chiama non ha niente da ritirare.
    error NienteDaRitirare();

    /// @notice Il destinatario non ha accettato gli ETH.
    error InvioFallito();

    /// @notice Collega la Cassaforte; msg.value è il premio della taglia.
    /// @param c Cassaforte della sfida.
    constructor(Cassaforte c) payable {
        cassaforte = c;
    }

    // VULNERABILITÀ INTENZIONALE: front-running
    /// @notice Se la parola è giusta e nessuno ha ancora vinto, chi chiama diventa vincitore e
    ///         può ritirare tutto il saldo della taglia. Può chiamarla chiunque.
    /// @dev Nessun invio di ETH qui: il premio si ritira con ritira (Pull over Push).
    /// @param parola Parola proposta come soluzione.
    function rispondi(bytes32 parola) external {
        // PATTERN: Guard Check (L7)
        if (vincitore != address(0)) revert TagliaGiaVinta();
        if (!cassaforte.eGiusta(parola)) revert RispostaSbagliata();

        uint256 premio = address(this).balance;
        vincitore = msg.sender;
        daRitirare[msg.sender] = premio;
        emit TagliaVinta(msg.sender, premio);
    }

    // PATTERN: Pull over Push (L7)
    // PATTERN: Checks-Effects-Interactions (L7)
    /// @notice Invia a chi chiama il suo importo da ritirare. Serve un importo maggiore di 0.
    /// @dev Il vincitore va a prendersi il premio (pull) invece di riceverlo dentro rispondi.
    function ritira() external nonReentrant {
        // 1. Checks
        // PATTERN: Guard Check (L7)
        uint256 importo = daRitirare[msg.sender];
        if (importo == 0) revert NienteDaRitirare();

        // 2. Effects: chi rientrasse da qui in poi troverebbe l'importo già a 0.
        daRitirare[msg.sender] = 0;

        // 3. Interactions: l'invio arriva per ultimo.
        (bool ok, ) = msg.sender.call{value: importo}("");
        if (!ok) revert InvioFallito();
    }
}
