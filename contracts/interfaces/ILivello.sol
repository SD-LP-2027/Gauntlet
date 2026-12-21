// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice Interfaccia che ogni fabbrica di livello implementa. Solo Gauntlet la chiama.
interface ILivello {
    /// @notice Crea un'istanza del livello per `studente`. msg.value = COSTO_ISTANZA.
    /// @dev Deve revertire con SoloGauntlet() se msg.sender non è Gauntlet
    ///      e con ImportoErrato() se msg.value != COSTO_ISTANZA.
    function creaIstanza(address studente) external payable returns (address istanza);

    /// @notice true se `istanza` risulta risolta. È view: non cambia stato.
    function verifica(address istanza, address studente) external view returns (bool);

    /// @notice Nome leggibile del livello.
    function nome() external view returns (string memory);
    /// @notice Punti assegnati a chi risolve il livello.
    function punti() external view returns (uint256);
}
