// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title La Lotteria (livello 2, vulnerabile)
/// @notice Istanza del livello 2. Chi indovina il numero estratto, da 0 a 99, vince tutto il saldo.
/// @dev Il numero estratto si calcola solo da dati che chiunque conosce nella stessa transazione:
///      è una casualità prevedibile, voluta per il laboratorio.
contract Lotteria {
    /// @notice Importo da pagare per ogni giocata.
    uint256 public constant PUNTATA = 0.0001 ether;

    /// @notice Emesso a ogni giocata.
    /// @param chi Chi ha giocato.
    /// @param numero Numero scelto dal giocatore.
    /// @param estratto Numero estratto dalla lotteria.
    event Giocata(address indexed chi, uint256 numero, uint256 estratto);

    /// @notice Crea la lotteria: gli ETH inviati sono il montepremi.
    constructor() payable {}

    // VULNERABILITÀ INTENZIONALE: casualità prevedibile
    /// @notice Gioca `numero` pagando esattamente PUNTATA. Se `numero` è uguale al numero
    ///         estratto, invia tutto il saldo della lotteria a chi ha giocato.
    /// @param numero Numero scelto dal giocatore, da 0 a 99.
    function gioca(uint256 numero) external payable {
        require(msg.value == PUNTATA, "Puntata errata");
        uint256 estratto = uint256(keccak256(abi.encodePacked(
            blockhash(block.number - 1), block.timestamp, msg.sender))) % 100;
        emit Giocata(msg.sender, numero, estratto);
        if (numero == estratto) {
            (bool ok, ) = msg.sender.call{value: address(this).balance}("");
            require(ok, "Invio fallito");
        }
    }
}
