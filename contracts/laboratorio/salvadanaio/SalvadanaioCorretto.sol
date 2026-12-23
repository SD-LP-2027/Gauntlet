// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title Salvadanaio corretto
/// @notice Versione corretta del livello 4: gli ETH forzati non impediscono più di raggiungere
///         l'obiettivo e di rompere il salvadanaio.
/// @dev La difesa principale è la contabilità interna: versa e rompi guardano totaleVersato, che
///      cambia solo quando lo decide il contratto, e mai il saldo reale. Il confronto >= al posto
///      di == evita in più il blocco se il totale superasse l'obiettivo, per esempio con un saldo
///      iniziale che non è un multiplo di QUOTA.
contract SalvadanaioCorretto {
    /// @notice Importo esatto di ogni versamento.
    uint256 public constant QUOTA = 0.0001 ether;

    /// @notice Totale versato da raggiungere per rompere il salvadanaio.
    uint256 public constant OBIETTIVO = 0.002 ether;

    /// @notice Chi riceve il contenuto quando il salvadanaio si rompe.
    address public immutable beneficiario;

    /// @notice ETH entrati dal costruttore e da versa, e non ancora usciti con rompi.
    uint256 public totaleVersato;

    /// @notice Emesso a ogni versamento.
    /// @param chi Chi ha versato.
    /// @param importo Importo versato in wei.
    event Versamento(address indexed chi, uint256 importo);

    /// @notice Emesso quando il salvadanaio viene rotto.
    /// @param beneficiario Chi riceve gli ETH.
    /// @param importo Importo contabilizzato inviato, in wei.
    event Rottura(address indexed beneficiario, uint256 importo);

    /// @notice Emesso quando il beneficiario recupera gli ETH forzati nel contratto.
    /// @param beneficiario Chi riceve gli ETH.
    /// @param importo Eccedenza inviata, in wei.
    event EccedenzaRecuperata(address indexed beneficiario, uint256 importo);

    /// @notice msg.value è diverso da QUOTA.
    error QuotaErrata();

    /// @notice Il totale versato ha già raggiunto OBIETTIVO.
    error SalvadanaioPieno();

    /// @notice Il totale versato è ancora minore di OBIETTIVO.
    error ObiettivoNonRaggiunto();

    /// @notice Chi ha chiamato non è il beneficiario.
    error SoloBeneficiario();

    /// @notice Non ci sono ETH oltre a quelli contabilizzati.
    error NessunaEccedenza();

    /// @notice Il beneficiario non ha accettato gli ETH.
    error InvioFallito();

    /// @notice Crea il salvadanaio: gli ETH inviati sono il primo importo contabilizzato.
    /// @param beneficiario_ Chi riceverà il contenuto.
    constructor(address beneficiario_) payable {
        beneficiario = beneficiario_;
        totaleVersato = msg.value;
    }

    /// @notice Versa una quota. Può chiamarla chiunque, con msg.value uguale a QUOTA, finché il
    ///         totale versato è minore di OBIETTIVO.
    function versa() external payable {
        // PATTERN: Guard Check (L7)
        if (msg.value != QUOTA) revert QuotaErrata();
        if (totaleVersato >= OBIETTIVO) revert SalvadanaioPieno();

        totaleVersato += msg.value;
        emit Versamento(msg.sender, msg.value);
    }

    // PATTERN: Checks-Effects-Interactions (L7)
    /// @notice Se il totale versato ha raggiunto OBIETTIVO, lo invia al beneficiario.
    ///         Può chiamarla chiunque: gli ETH vanno comunque al beneficiario.
    function rompi() external {
        // 1. Checks
        // PATTERN: Guard Check (L7)
        if (totaleVersato < OBIETTIVO) revert ObiettivoNonRaggiunto();

        // 2. Effects: chi rientrasse durante l'invio troverebbe il totale già a 0.
        uint256 importo = totaleVersato;
        totaleVersato = 0;
        emit Rottura(beneficiario, importo);

        // 3. Interactions: si invia solo l'importo contabilizzato, non tutto il saldo.
        (bool ok, ) = beneficiario.call{value: importo}("");
        if (!ok) revert InvioFallito();
    }

    /// @notice Invia al beneficiario gli ETH arrivati senza passare da versa.
    ///         Può chiamarla solo il beneficiario.
    /// @dev address(this).balance serve solo a calcolare l'eccedenza: nessuna decisione di versa o
    ///      rompi dipende da questo valore, quindi forzare ETH non blocca nulla. Il saldo reale
    ///      non è mai minore di totaleVersato, perché ogni wei contabilizzato è entrato davvero e
    ///      rompi lo toglie dal totale prima di inviarlo: la sottrazione non va in underflow.
    function recuperaEccedenza() external {
        // PATTERN: Access Restriction (L7)
        if (msg.sender != beneficiario) revert SoloBeneficiario();

        // PATTERN: Guard Check (L7)
        uint256 eccedenza = address(this).balance - totaleVersato;
        // slither-disable-next-line incorrect-equality Motivo: eccedenza == 0 rifiuta solo una chiamata inutile; ETH forzati la rendono > 0, non bloccano nulla.
        if (eccedenza == 0) revert NessunaEccedenza();

        emit EccedenzaRecuperata(beneficiario, eccedenza);
        (bool ok, ) = beneficiario.call{value: eccedenza}("");
        if (!ok) revert InvioFallito();
    }
}
