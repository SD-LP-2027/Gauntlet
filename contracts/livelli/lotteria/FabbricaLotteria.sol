// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ILivello} from "../../interfaces/ILivello.sol";
import {Lotteria} from "./Lotteria.sol";

// PATTERN: Factory Creation (L7)
/// @title Fabbrica della Lotteria
/// @notice Fabbrica del livello 2 "La Lotteria". Gauntlet la chiama per creare un'istanza per
///         uno studente e per verificare se l'istanza è stata risolta.
/// @dev Il costo dell'istanza diventa il montepremi della Lotteria creata.
contract FabbricaLotteria is ILivello {
    /// @notice Indirizzo del contratto Gauntlet, l'unico che può creare istanze.
    address public immutable gauntlet;

    /// @notice Prezzo di un'istanza, uguale per tutti i livelli. Diventa il montepremi.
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

    /// @notice Crea una Lotteria per `studente`, con COSTO_ISTANZA come montepremi.
    ///         Solo Gauntlet può chiamarla, pagando esattamente COSTO_ISTANZA.
    /// @param studente Studente a cui appartiene l'istanza.
    /// @return istanza Indirizzo della Lotteria creata.
    function creaIstanza(address studente) external payable soloGauntlet returns (address istanza) {
        // PATTERN: Guard Check (L7)
        if (msg.value != COSTO_ISTANZA) revert ImportoErrato();

        // PATTERN: Factory Creation (L7)
        istanza = address(new Lotteria{value: msg.value}());
        emit IstanzaGenerata(studente, istanza);
    }

    /// @notice true se la Lotteria è stata svuotata, cioè se qualcuno ha vinto il montepremi.
    /// @dev Il secondo parametro (studente) non serve a questo livello, quindi non ha nome.
    /// @param istanza Indirizzo della Lotteria da controllare.
    /// @return true se il saldo dell'istanza è 0.
    function verifica(address istanza, address) external view returns (bool) {
        return istanza.balance == 0;
    }

    /// @notice Nome leggibile del livello.
    /// @return Il nome "La Lotteria".
    function nome() external pure returns (string memory) {
        return "La Lotteria";
    }

    /// @notice Punti assegnati a chi risolve il livello.
    /// @return Sempre 100.
    function punti() external pure returns (uint256) {
        return 100;
    }
}
