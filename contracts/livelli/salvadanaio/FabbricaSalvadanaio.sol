// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ILivello} from "../../interfaces/ILivello.sol";
import {Salvadanaio} from "./Salvadanaio.sol";

// PATTERN: Factory Creation (L7)
/// @title Fabbrica del Salvadanaio
/// @notice Fabbrica del livello 4 "Il Salvadanaio". Gauntlet la chiama per creare un'istanza per
///         uno studente e per verificare se l'istanza è stata risolta.
/// @dev Il costo dell'istanza diventa il saldo iniziale del Salvadanaio: 10 quote su 20.
contract FabbricaSalvadanaio is ILivello {
    /// @notice Indirizzo del contratto Gauntlet, l'unico che può creare istanze.
    address public immutable gauntlet;

    /// @notice Prezzo di un'istanza, uguale per tutti i livelli. Diventa il saldo iniziale.
    uint256 public constant COSTO_ISTANZA = 0.001 ether;

    /// @notice Emesso quando viene creata un'istanza per uno studente.
    /// @param studente Studente a cui appartiene l'istanza.
    /// @param istanza Indirizzo dell'istanza creata.
    event IstanzaGenerata(address indexed studente, address istanza);

    /// @notice Chi ha chiamato non è Gauntlet.
    error SoloGauntlet();

    /// @notice msg.value è diverso da COSTO_ISTANZA.
    error ImportoErrato();

    // PATTERN: Access Restriction (L7)
    /// @notice Lascia passare solo le chiamate che arrivano da Gauntlet.
    modifier soloGauntlet() {
        if (msg.sender != gauntlet) revert SoloGauntlet();
        _;
    }

    /// @notice Salva l'indirizzo di Gauntlet, che non potrà più cambiare.
    /// @param gauntlet_ Indirizzo del contratto Gauntlet.
    constructor(address gauntlet_) {
        gauntlet = gauntlet_;
    }

    /// @notice Crea un Salvadanaio con `studente` come beneficiario e COSTO_ISTANZA come saldo
    ///         iniziale. Solo Gauntlet può chiamarla, pagando esattamente COSTO_ISTANZA.
    /// @param studente Studente a cui appartiene l'istanza.
    /// @return istanza Indirizzo del Salvadanaio creato.
    function creaIstanza(address studente) external payable soloGauntlet returns (address istanza) {
        // PATTERN: Guard Check (L7)
        if (msg.value != COSTO_ISTANZA) revert ImportoErrato();

        // PATTERN: Factory Creation (L7)
        istanza = address(new Salvadanaio{value: msg.value}(studente));
        emit IstanzaGenerata(studente, istanza);
    }

    /// @notice true se nel Salvadanaio sono stati forzati degli ETH che ne bloccano la rottura.
    /// @dev Il secondo parametro (studente) non serve a questo livello, quindi non ha nome.
    /// @param istanza Indirizzo del Salvadanaio da controllare.
    /// @return true se il saldo non è un multiplo di QUOTA oppure supera OBIETTIVO.
    function verifica(address istanza, address) external view returns (bool) {
        uint256 quota = Salvadanaio(istanza).QUOTA();
        uint256 obiettivo = Salvadanaio(istanza).OBIETTIVO();
        uint256 saldo = istanza.balance;

        // Con il solo versa nessuna delle due condizioni può diventare vera: si parte da 10 quote,
        // ogni versamento ne aggiunge esattamente una e versa rifiuta di superare OBIETTIVO; rompi
        // riporta il saldo a 0. Quindi, se una è vera, sono stati forzati degli ETH.
        return saldo % quota != 0 || saldo > obiettivo;
    }

    /// @notice Nome leggibile del livello.
    /// @return Il nome "Il Salvadanaio".
    function nome() external pure returns (string memory) {
        return "Il Salvadanaio";
    }

    /// @notice Punti assegnati a chi risolve il livello.
    /// @return Sempre 100.
    function punti() external pure returns (uint256) {
        return 100;
    }
}
