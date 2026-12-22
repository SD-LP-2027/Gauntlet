// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title Il Salvadanaio (livello 4, vulnerabile)
/// @notice Si riempie una quota alla volta e si rompe solo quando contiene esattamente
///         OBIETTIVO: a quel punto tutto il contenuto va al beneficiario.
/// @dev Contratto volutamente vulnerabile: la versione corretta è SalvadanaioCorretto.
///      Non ha receive né fallback, quindi un normale invio di ETH viene respinto. È ciò che fa
///      credere, sbagliando, che il saldo possa cambiare solo con versa.
contract Salvadanaio {
    /// @notice Importo esatto di ogni versamento.
    uint256 public constant QUOTA = 0.0001 ether;

    /// @notice Saldo da raggiungere per rompere il salvadanaio.
    uint256 public constant OBIETTIVO = 0.002 ether;

    /// @notice Chi riceve il contenuto quando il salvadanaio si rompe.
    address public immutable beneficiario;

    /// @notice Crea il salvadanaio: gli ETH inviati sono il saldo iniziale.
    /// @param beneficiario_ Chi riceverà il contenuto.
    constructor(address beneficiario_) payable {
        beneficiario = beneficiario_;
    }

    /// @notice Versa una quota. Può chiamarla chiunque, con msg.value uguale a QUOTA, finché il
    ///         salvadanaio non è pieno.
    function versa() external payable {
        require(msg.value == QUOTA, "Quota errata");
        // Qui address(this).balance comprende già msg.value: si controlla il saldo DOPO il
        // versamento, quindi con <= la quota che raggiunge esattamente OBIETTIVO è accettata.
        require(address(this).balance <= OBIETTIVO, "Salvadanaio pieno");
    }

    // VULNERABILITÀ INTENZIONALE: logica basata su address(this).balance con uguaglianza stretta
    /// @notice Se il saldo è esattamente OBIETTIVO, lo invia tutto al beneficiario.
    ///         Può chiamarla chiunque.
    /// @dev Basta 1 wei arrivato senza passare da versa perché l'uguaglianza non sia più vera.
    function rompi() external {
        require(address(this).balance == OBIETTIVO, "Obiettivo non raggiunto");
        (bool ok, ) = beneficiario.call{value: address(this).balance}("");
        require(ok, "Invio fallito");
    }
}
