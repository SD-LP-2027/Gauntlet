// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ILivello} from "../../interfaces/ILivello.sol";
import {BuonoFirmato} from "./BuonoFirmato.sol";

// PATTERN: Factory Creation (L7)
/// @title Fabbrica del Buono firmato
/// @notice Crea un BuonoFirmato per ogni studente e controlla se è stato svuotato.
contract FabbricaBuono is ILivello {
    /// @notice Indirizzo del contratto Gauntlet, l'unico che può creare istanze.
    address public immutable gauntlet;

    /// @notice Indirizzo che ha firmato il buono, uguale per tutte le istanze.
    address public immutable firmatario;

    /// @notice Chi riceve gli ETH del buono.
    address public immutable destinatario;

    /// @notice Importo del buono in wei.
    uint256 public immutable importo;

    /// @notice Prezzo di un'istanza, uguale per tutti i livelli.
    uint256 public constant COSTO_ISTANZA = 0.001 ether;

    /// @dev Firma del buono. private non la rende segreta: lo storage si può leggere da fuori, e
    ///      l'evento BuonoRiscattato la pubblica comunque. Non è immutable perché bytes non può esserlo.
    bytes private firma;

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

    /// @notice Salva Gauntlet e i dati del buono, già firmato prima del deploy.
    /// @param gauntlet_ Indirizzo del contratto Gauntlet.
    /// @param firmatario_ Indirizzo che ha firmato il buono.
    /// @param destinatario_ Chi riceve gli ETH del buono.
    /// @param importo_ Importo del buono in wei.
    /// @param firma_ Firma del buono.
    constructor(
        address gauntlet_,
        address firmatario_,
        address destinatario_,
        uint256 importo_,
        bytes memory firma_
    ) {
        gauntlet = gauntlet_;
        firmatario = firmatario_;
        destinatario = destinatario_;
        importo = importo_;
        firma = firma_;
    }

    /// @notice Crea un BuonoFirmato per `studente` con un fondo di COSTO_ISTANZA e riscatta il buono
    ///         una volta. Solo Gauntlet può chiamarla, pagando esattamente COSTO_ISTANZA.
    /// @dev Il riscatto rende pubblica la firma, nell'evento BuonoRiscattato dell'istanza.
    /// @param studente Studente a cui appartiene l'istanza.
    /// @return istanza Indirizzo del BuonoFirmato creato.
    function creaIstanza(address studente) external payable soloGauntlet returns (address istanza) {
        // PATTERN: Guard Check (L7)
        if (msg.value != COSTO_ISTANZA) revert ImportoErrato();

        // PATTERN: Factory Creation (L7)
        BuonoFirmato buono = new BuonoFirmato{value: msg.value}(firmatario);

        istanza = address(buono);
        emit IstanzaGenerata(studente, istanza);

        buono.riscatta(destinatario, importo, firma);
    }

    /// @notice true se il fondo dei buoni è stato svuotato.
    /// @dev Il secondo parametro (studente) non serve a questo livello, quindi non ha nome. Non si
    ///      chiede saldo 0: chiunque può forzare qualche wei nell'istanza con selfdestruct, e la firma
    ///      riusata preleva a passi di importo, quindi lascerebbe quel resto e non vincerebbe mai.
    /// @param istanza Indirizzo del BuonoFirmato da controllare.
    /// @return true se nell'istanza resta meno di un buono (saldo minore di importo).
    function verifica(address istanza, address) external view returns (bool) {
        return istanza.balance < importo;
    }

    /// @notice Nome leggibile del livello.
    /// @return Il nome "Il Buono firmato".
    function nome() external pure returns (string memory) {
        return "Il Buono firmato";
    }

    /// @notice Punti assegnati a chi risolve il livello.
    /// @return Sempre 100.
    function punti() external pure returns (uint256) {
        return 100;
    }
}
