// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title Il Buono firmato (livello 3, vulnerabile)
/// @notice Custodisce un fondo in ETH e paga i buoni firmati dal firmatario. L'obiettivo dello
///         studente è svuotare il fondo.
/// @dev Contratto volutamente vulnerabile: la versione corretta è BuonoCorretto.
///      Non ha receive né fallback: il fondo arriva solo dal costruttore.
contract BuonoFirmato {
    /// @notice Indirizzo che firma i buoni.
    address public immutable firmatario;

    /// @notice Emesso a ogni riscatto.
    /// @param destinatario Chi riceve gli ETH.
    /// @param importo Importo pagato in wei.
    /// @param firma Firma del buono, che da qui in poi chiunque può leggere.
    event BuonoRiscattato(address indexed destinatario, uint256 importo, bytes firma);

    /// @notice Salva il firmatario, che non potrà più cambiare. msg.value è il fondo dei buoni.
    /// @param firmatario_ Indirizzo che firma i buoni.
    constructor(address firmatario_) payable {
        firmatario = firmatario_;
    }

    // VULNERABILITÀ INTENZIONALE: riuso della firma
    /// @notice Paga `importo` a `destinatario` se `firma` è del firmatario. Può chiamarla chiunque.
    /// @dev Il messaggio firmato contiene solo destinatario e importo: niente nonce, indirizzo del
    ///      contratto o chainId. Le firme usate non vengono registrate, quindi la stessa firma vale
    ///      più volte, su altre istanze e su altre catene.
    /// @param destinatario Chi riceve gli ETH.
    /// @param importo Importo del buono in wei.
    /// @param firma Firma di 65 byte: r (32), s (32) e v (1).
    function riscatta(address destinatario, uint256 importo, bytes calldata firma) external {
        require(firma.length == 65, "Firma non valida");

        bytes32 h = keccak256(abi.encodePacked(destinatario, importo));
        bytes32 messaggio = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", h));

        bytes32 r = bytes32(firma[0:32]);
        bytes32 s = bytes32(firma[32:64]);
        uint8 v = uint8(firma[64]);

        // s non viene controllato: anche (r, n - s, v invertito) è una firma valida dello stesso buono.
        // VULNERABILITÀ INTENZIONALE: firma malleabile
        address recuperato = ecrecover(messaggio, v, r, s);
        // Con una firma non valida ecrecover non fa revert: restituisce address(0).
        require(recuperato != address(0) && recuperato == firmatario, "Firma non valida");

        emit BuonoRiscattato(destinatario, importo, firma);
        (bool ok, ) = destinatario.call{value: importo}("");
        require(ok, "Invio fallito");
    }
}
