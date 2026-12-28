// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ILivello} from "../../interfaces/ILivello.sol";
import {Caveau} from "./Caveau.sol";

// PATTERN: Factory Creation (L7)
/// @title Fabbrica del Caveau
/// @notice Crea un Caveau per ogni studente e controlla se è stato svuotato.
contract FabbricaCaveau is ILivello {
    /// @notice Indirizzo del contratto Gauntlet, l'unico che può creare istanze.
    address public immutable gauntlet;

    /// @notice Prezzo di un'istanza, uguale per tutti i livelli.
    uint256 public constant COSTO_ISTANZA = 0.001 ether;

    /// @notice Emesso quando viene creata un'istanza per uno studente.
    /// @param studente Studente a cui appartiene l'istanza.
    /// @param istanza Indirizzo dell'istanza creata.
    event IstanzaGenerata(address indexed studente, address istanza);

    /// @notice Il Caveau conta come svuotato se resta meno di questo importo (lo stesso DEPOSITO di
    ///         LadroCaveau).
    /// @dev Non si chiede saldo 0: chiunque può forzare qualche wei nell'istanza con selfdestruct, e
    ///      l'attacco preleva a passi di DEPOSITO, quindi lascerebbe quel resto e non vincerebbe mai.
    uint256 public constant SOGLIA_SVUOTATO = 0.0001 ether;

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

    /// @notice Crea un Caveau per `studente` e ci deposita COSTO_ISTANZA. Solo Gauntlet può
    ///         chiamarla, pagando esattamente COSTO_ISTANZA.
    /// @dev Per il Caveau il depositante è questa fabbrica: i suoi ETH sono la "vittima" dell'attacco.
    /// @param studente Studente a cui appartiene l'istanza.
    /// @return istanza Indirizzo del Caveau creato.
    function creaIstanza(address studente) external payable soloGauntlet returns (address istanza) {
        // PATTERN: Guard Check (L7)
        if (msg.value != COSTO_ISTANZA) revert ImportoErrato();

        // PATTERN: Factory Creation (L7)
        Caveau caveau = new Caveau();
        caveau.deposita{value: msg.value}();

        istanza = address(caveau);
        emit IstanzaGenerata(studente, istanza);
    }

    /// @notice true se il Caveau è stato svuotato.
    /// @dev Il secondo parametro (studente) non serve a questo livello, quindi non ha nome.
    /// @param istanza Indirizzo del Caveau da controllare.
    /// @return true se il saldo dell'istanza è minore di SOGLIA_SVUOTATO.
    function verifica(address istanza, address) external view returns (bool) {
        return istanza.balance < SOGLIA_SVUOTATO;
    }

    /// @notice Nome leggibile del livello.
    /// @return Il nome "Il Caveau".
    function nome() external pure returns (string memory) {
        return "Il Caveau";
    }

    /// @notice Punti assegnati a chi risolve il livello.
    /// @return Sempre 100.
    function punti() external pure returns (uint256) {
        return 100;
    }
}
