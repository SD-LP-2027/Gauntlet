// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";

/// @title Buono corretto
/// @notice Versione corretta del livello 3: ogni buono firmato vale una volta sola, su questo
///         contratto, su questa catena e fino alla scadenza.
/// @dev Il dominio EIP-712 (nome, versione, chainId, indirizzo del contratto) entra nel digest e
///      lega la firma a questa catena e a questo contratto: altrove il digest è diverso.
contract BuonoCorretto is EIP712 {
    /// @notice Dati firmati di un buono.
    /// @dev Il nonce distingue due buoni altrimenti identici; la scadenza limita la durata.
    struct Buono {
        address destinatario;
        uint256 importo;
        uint256 nonce;
        uint256 scadenza;
    }

    /// @notice Hash della descrizione del tipo Buono, richiesto da EIP-712.
    bytes32 public constant TIPO_BUONO =
        keccak256("Buono(address destinatario,uint256 importo,uint256 nonce,uint256 scadenza)");

    /// @notice Indirizzo che firma i buoni.
    address public immutable firmatario;

    /// @notice true se il buono con quel digest è già stato riscattato.
    /// @dev Si registra il digest e non la firma: due firme diverse ma equivalenti dello stesso buono
    ///      hanno lo stesso digest, quindi il buono vale comunque una volta sola. Il controllo di s
    ///      fatto da ECDSA è una difesa in più.
    mapping(bytes32 digest => bool) public usati;

    /// @notice Emesso a ogni riscatto.
    /// @param destinatario Chi riceve gli ETH.
    /// @param importo Importo pagato in wei.
    /// @param firma Firma del buono.
    event BuonoRiscattato(address indexed destinatario, uint256 importo, bytes firma);

    /// @notice Il buono è già stato riscattato.
    error BuonoGiaUsato();

    /// @notice La scadenza del buono è passata.
    error BuonoScaduto();

    /// @notice La firma non è del firmatario, oppure è di un buono o di un dominio diverso.
    error FirmaNonValida();

    /// @notice Il destinatario non ha ricevuto gli ETH.
    error InvioFallito();

    /// @notice Salva il firmatario e imposta il dominio EIP-712. msg.value è il fondo dei buoni.
    /// @param firmatario_ Indirizzo che firma i buoni.
    constructor(address firmatario_) payable EIP712("Gauntlet Buoni", "1") {
        firmatario = firmatario_;
    }

    // PATTERN: Checks-Effects-Interactions (L7)
    /// @notice Paga un buono firmato, una volta sola. Può chiamarla chiunque: gli ETH vanno sempre
    ///         al destinatario scritto nel buono.
    /// @dev Checks-Effects-Interactions è l'ordine delle tre parti; Guard Check sono i soli controlli.
    ///      ECDSA.recover respinge da sola la firma malleabile, con ECDSAInvalidSignatureS.
    /// @param buono Dati del buono.
    /// @param firma Firma EIP-712 del buono, fatta dal firmatario.
    function riscatta(Buono calldata buono, bytes calldata firma) external {
        // 1. Checks
        // PATTERN: Guard Check (L7)
        if (block.timestamp > buono.scadenza) revert BuonoScaduto();
        bytes32 digest = _hashTypedDataV4(
            keccak256(abi.encode(TIPO_BUONO, buono.destinatario, buono.importo, buono.nonce, buono.scadenza))
        );
        if (ECDSA.recover(digest, firma) != firmatario) revert FirmaNonValida();
        if (usati[digest]) revert BuonoGiaUsato();

        // 2. Effects: da qui in poi il buono risulta usato, anche per chi rientrasse durante l'invio.
        usati[digest] = true;
        emit BuonoRiscattato(buono.destinatario, buono.importo, firma);

        // 3. Interactions: l'invio arriva per ultimo.
        // slither-disable-next-line arbitrary-send-eth Motivo: il destinatario è scritto nel buono firmato dal firmatario e verificato con ECDSA.recover.
        (bool ok, ) = buono.destinatario.call{value: buono.importo}("");
        if (!ok) revert InvioFallito();
    }
}
