// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title Il Caveau (livello 1, vulnerabile)
/// @notice Ognuno deposita ETH e può riprendersi il proprio saldo. L'obiettivo dello studente è
///         svuotarlo tutto, compresi gli ETH depositati dagli altri.
/// @dev Contratto volutamente vulnerabile: la versione corretta è CaveauCorretto.
///      Non ha receive né fallback: gli ETH si depositano solo con deposita.
contract Caveau {
    /// @notice ETH depositati da ogni indirizzo.
    mapping(address => uint256) public saldi;

    /// @notice Emesso a ogni deposito.
    /// @param chi Chi ha depositato.
    /// @param importo Importo depositato in wei.
    event Deposito(address indexed chi, uint256 importo);

    /// @notice Emesso alla fine di ogni prelievo.
    /// @param chi Chi ha prelevato.
    /// @param importo Importo prelevato in wei.
    event Prelievo(address indexed chi, uint256 importo);

    /// @notice Aggiunge msg.value al saldo di chi chiama. Può chiamarla chiunque.
    function deposita() external payable {
        saldi[msg.sender] += msg.value;
        emit Deposito(msg.sender, msg.value);
    }

    // VULNERABILITÀ INTENZIONALE: reentrancy
    /// @notice Invia a chi chiama tutto il suo saldo. Serve un saldo maggiore di 0.
    /// @dev L'invio passa il controllo a msg.sender quando il suo saldo non è ancora azzerato:
    ///      se è un contratto, può richiamare preleva e farsi pagare di nuovo.
    function preleva() external {
        uint256 importo = saldi[msg.sender];
        require(importo > 0, "Niente da prelevare");
        (bool ok, ) = msg.sender.call{value: importo}("");   // interazione PRIMA dell'effetto
        require(ok, "Invio fallito");
        saldi[msg.sender] = 0;
        emit Prelievo(msg.sender, importo);
    }
}
