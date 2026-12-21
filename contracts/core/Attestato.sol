// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/// @title Attestato
/// @notice Attestato di superamento di un livello di Gauntlet: un token ERC-721 non trasferibile
///         (soulbound). Ogni studente può avere al massimo un attestato per livello.
/// @dev Solo chi ha il ruolo CONIATORE (il contratto Gauntlet) può coniare. I trasferimenti e le
///      approvazioni sono sempre rifiutati. Segue in modo minimale ERC-5192 (evento Locked e
///      funzione locked).
contract Attestato is ERC721, AccessControl {
    /// @notice Identificatore del ruolo che può coniare gli attestati.
    bytes32 public constant CONIATORE = keccak256("CONIATORE");

    /// @dev Id del prossimo attestato. Parte da 1 perché 0 in attestatoDi vuol dire "nessun attestato".
    uint256 private prossimoId = 1;

    /// @notice Livello a cui si riferisce ogni attestato.
    mapping(uint256 tokenId => uint256) public livelloDi;

    /// @notice Attestato di uno studente per un livello (0 se non c'è).
    mapping(address studente => mapping(uint256 idLivello => uint256 tokenId)) public attestatoDi;

    /// @notice Emesso quando un attestato viene coniato: da quel momento è bloccato per sempre.
    /// @param tokenId Id dell'attestato coniato.
    event Locked(uint256 tokenId);

    /// @notice Si è tentato di trasferire o approvare un attestato, che non è trasferibile.
    error NonTrasferibile();

    /// @notice Lo studente ha già l'attestato per questo livello.
    error AttestatoGiaPresente();

    /// @notice Imposta nome e simbolo del token e dà DEFAULT_ADMIN_ROLE a chi fa il deploy.
    /// @dev L'amministratore serve per dare poi il ruolo CONIATORE a Gauntlet. Il costruttore non
    ///      assegna CONIATORE a nessuno.
    constructor() ERC721("Attestato Gauntlet", "GAUNTLET") {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    /// @notice Conia l'attestato di `studente` per il livello `idLivello`.
    ///         Solo chi ha il ruolo CONIATORE può chiamarla.
    /// @param studente Studente che riceve l'attestato.
    /// @param idLivello Id del livello superato.
    /// @return tokenId Id dell'attestato coniato.
    // PATTERN: Access Restriction (L7)
    function conia(address studente, uint256 idLivello) external onlyRole(CONIATORE) returns (uint256 tokenId) {
        // PATTERN: Guard Check (L7)
        if (attestatoDi[studente][idLivello] != 0) revert AttestatoGiaPresente();

        tokenId = prossimoId;
        prossimoId = tokenId + 1;
        livelloDi[tokenId] = idLivello;
        attestatoDi[studente][idLivello] = tokenId;

        // Si usa _mint e non _safeMint: _safeMint chiamerebbe onERC721Received sul destinatario,
        // che può essere un contratto dello studente. Quel contratto potrebbe richiamare Gauntlet
        // durante consegna (reentrancy). _mint non chiama il destinatario.
        _mint(studente, tokenId);
        emit Locked(tokenId);
    }

    /// @notice Dice se un attestato è bloccato: lo è sempre, se esiste.
    /// @dev Se il token non esiste fa revert con ERC721NonexistentToken.
    /// @param tokenId Id dell'attestato.
    /// @return Sempre true per un attestato esistente.
    function locked(uint256 tokenId) external view returns (bool) {
        _requireOwned(tokenId);
        return true;
    }

    /// @notice Le approvazioni non sono permesse: fa sempre revert con NonTrasferibile.
    /// @dev I parametri (destinatario e tokenId) non servono, quindi non hanno nome.
    function approve(address, uint256) public pure override {
        revert NonTrasferibile();
    }

    /// @notice Le approvazioni non sono permesse: fa sempre revert con NonTrasferibile.
    /// @dev I parametri (operatore e approvato) non servono, quindi non hanno nome.
    function setApprovalForAll(address, bool) public pure override {
        revert NonTrasferibile();
    }

    /// @notice Dice se il contratto implementa un'interfaccia (ERC-165).
    /// @param interfaceId Id dell'interfaccia da controllare.
    /// @return true se l'interfaccia è supportata da ERC721 o da AccessControl.
    function supportsInterface(bytes4 interfaceId) public view override(ERC721, AccessControl) returns (bool) {
        return super.supportsInterface(interfaceId);
    }

    /// @dev Punto unico per conio, trasferimento e distruzione dei token in ERC721. Permette solo il
    ///      conio (proprietario attuale = 0) e la distruzione (to = 0); un trasferimento fa revert.
    ///      Così un solo controllo copre transferFrom e le due versioni di safeTransferFrom.
    function _update(address to, uint256 tokenId, address auth) internal override returns (address) {
        address proprietario = _ownerOf(tokenId);
        if (proprietario != address(0) && to != address(0)) revert NonTrasferibile();
        return super._update(to, tokenId, auth);
    }
}
