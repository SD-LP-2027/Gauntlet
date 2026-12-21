// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ILivello} from "../interfaces/ILivello.sol";
import {IstanzaFinta} from "./IstanzaFinta.sol";

// PATTERN: Factory Creation (L7)
/// @title Livello finto
/// @notice Fabbrica di prova che implementa ILivello. Serve solo nei test di Gauntlet:
///         crea istanze di IstanzaFinta, che il test può segnare come risolte.
/// @dev Gli ETH ricevuti in creaIstanza restano in questo contratto: è solo un contratto di test.
contract LivelloFinto is ILivello {
    /// @notice Indirizzo del contratto Gauntlet, l'unico che può creare istanze.
    address public immutable gauntlet;

    /// @notice Prezzo di un'istanza, uguale per tutti i livelli.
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

    /// @notice Crea un'IstanzaFinta per `studente`. Solo Gauntlet può chiamarla,
    ///         pagando esattamente COSTO_ISTANZA.
    /// @param studente Studente a cui appartiene l'istanza.
    /// @return istanza Indirizzo dell'istanza creata.
    function creaIstanza(address studente) external payable soloGauntlet returns (address istanza) {
        // PATTERN: Guard Check (L7)
        if (msg.value != COSTO_ISTANZA) revert ImportoErrato();

        // PATTERN: Factory Creation (L7)
        istanza = address(new IstanzaFinta());
        emit IstanzaGenerata(studente, istanza);
    }

    /// @notice true se l'istanza è stata segnata come risolta con IstanzaFinta.imposta(true).
    /// @dev Il secondo parametro (studente) non serve al livello finto, quindi non ha nome.
    /// @param istanza Indirizzo dell'istanza da controllare.
    /// @return true se l'istanza è risolta.
    function verifica(address istanza, address) external view returns (bool) {
        return IstanzaFinta(istanza).risolta();
    }

    /// @notice Nome leggibile del livello.
    /// @return Il nome "Livello finto".
    function nome() external pure returns (string memory) {
        return "Livello finto";
    }

    /// @notice Punti assegnati a chi risolve il livello.
    /// @return Sempre 100.
    function punti() external pure returns (uint256) {
        return 100;
    }
}
