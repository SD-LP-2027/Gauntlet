// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

import {Cassaforte} from "./Cassaforte.sol";

/// @title Taglia sicura
/// @notice Taglia sulla Cassaforte con commit-reveal: prima si registra un impegno con impegna,
///         poi, almeno ATTESA_MINIMA blocchi dopo, si rivela la parola con rivela. Il premio si
///         ritira con ritira.
/// @dev L'impegno è keccak256(abi.encode(parola, sale, indirizzo)): contiene l'indirizzo, quindi
///      un bot non può riusare l'impegno o la rivelazione di un altro.
contract TagliaSicura is ReentrancyGuard {
    // Un impegno: hash della risposta (parola, sale, indirizzo) e blocco in cui è stato
    // registrato (blocco = 0 vuol dire nessun impegno).
    struct Impegno {
        bytes32 hash;
        uint256 blocco;
    }

    /// @notice Blocchi che devono passare tra l'impegno e la rivelazione: rivela è accettata solo
    ///         da impegno.blocco + ATTESA_MINIMA in poi.
    /// @dev Contro chi si impegna solo DOPO aver visto la parola in una rivela altrui ancora in
    ///      attesa: deve aspettare ATTESA_MINIMA blocchi, e nel frattempo la rivela vera viene
    ///      inclusa. Se la rivela vera resta in attesa per più blocchi, chi copia può ancora vincere.
    uint256 public constant ATTESA_MINIMA = 3;

    /// @notice Cassaforte di cui bisogna trovare la parola segreta.
    Cassaforte public immutable cassaforte;

    /// @notice Vincitore della taglia (address(0) finché nessuno ha vinto).
    address public vincitore;

    /// @notice Ultimo impegno registrato da ogni indirizzo.
    mapping(address => Impegno) public impegni;

    /// @notice Importo che ogni indirizzo può ritirare con ritira.
    mapping(address => uint256) public daRitirare;

    /// @notice Emesso quando qualcuno registra un impegno.
    /// @param chi Chi ha registrato l'impegno.
    /// @param blocco Blocco in cui è stato registrato.
    event ImpegnoRegistrato(address indexed chi, uint256 blocco);

    /// @notice Emesso quando qualcuno vince la taglia.
    /// @param vincitore Chi ha vinto.
    /// @param premio Premio in wei, da ritirare con ritira.
    event TagliaVinta(address indexed vincitore, uint256 premio);

    /// @notice Qualcuno ha già vinto la taglia.
    error TagliaGiaVinta();

    /// @notice Chi chiama non ha un impegno, oppure parola, sale e indirizzo non corrispondono al
    ///         suo impegno.
    error ImpegnoNonValido();

    /// @notice Non sono ancora passati ATTESA_MINIMA blocchi dall'impegno.
    error RivelazioneTroppoPresto();

    /// @notice La parola rivelata non è quella della Cassaforte.
    error RispostaSbagliata();

    /// @notice Chi chiama non ha niente da ritirare.
    error NienteDaRitirare();

    /// @notice Il destinatario non ha accettato gli ETH.
    error InvioFallito();

    /// @notice Collega la Cassaforte; msg.value è il premio della taglia.
    /// @param c Cassaforte della sfida.
    constructor(Cassaforte c) payable {
        cassaforte = c;
    }

    // PATTERN: Commit-Reveal (L7)
    /// @notice Prima fase: registra l'impegno di chi chiama con il blocco attuale. Sovrascrive un
    ///         impegno precedente. Può chiamarla chiunque.
    /// @dev hashImpegno si calcola fuori dalla catena come keccak256(abi.encode(parola, sale,
    ///      indirizzo di chi chiama)). L'impegno non rivela la parola.
    /// @param hashImpegno Hash dell'impegno.
    function impegna(bytes32 hashImpegno) external {
        impegni[msg.sender] = Impegno(hashImpegno, block.number);
        emit ImpegnoRegistrato(msg.sender, block.number);
    }

    // PATTERN: Commit-Reveal (L7)
    /// @notice Seconda fase: se l'impegno di chi chiama esiste, è di un blocco precedente,
    ///         corrisponde a parola, sale e indirizzo di chi chiama, la parola è giusta e nessuno
    ///         ha ancora vinto, chi chiama diventa vincitore e può ritirare tutto il saldo.
    /// @dev Nessun invio di ETH qui: il premio si ritira con ritira (Pull over Push).
    /// @param parola Parola proposta come soluzione.
    /// @param sale Valore casuale usato per calcolare l'impegno.
    function rivela(bytes32 parola, bytes32 sale) external {
        // PATTERN: Guard Check (L7)
        Impegno storage mio = impegni[msg.sender];
        if (mio.blocco == 0) revert ImpegnoNonValido();
        if (block.number < mio.blocco + ATTESA_MINIMA) revert RivelazioneTroppoPresto();
        // msg.sender dentro l'hash: un impegno copiato da un altro indirizzo non torna mai.
        if (keccak256(abi.encode(parola, sale, msg.sender)) != mio.hash) revert ImpegnoNonValido();
        if (!cassaforte.eGiusta(parola)) revert RispostaSbagliata();
        if (vincitore != address(0)) revert TagliaGiaVinta();

        uint256 premio = address(this).balance;
        vincitore = msg.sender;
        daRitirare[msg.sender] = premio;
        emit TagliaVinta(msg.sender, premio);
    }

    // PATTERN: Pull over Push (L7)
    // PATTERN: Checks-Effects-Interactions (L7)
    /// @notice Invia a chi chiama il suo importo da ritirare. Serve un importo maggiore di 0.
    /// @dev Il vincitore va a prendersi il premio (pull) invece di riceverlo dentro rivela.
    function ritira() external nonReentrant {
        // 1. Checks
        // PATTERN: Guard Check (L7)
        uint256 importo = daRitirare[msg.sender];
        if (importo == 0) revert NienteDaRitirare();

        // 2. Effects: chi rientrasse da qui in poi troverebbe l'importo già a 0.
        daRitirare[msg.sender] = 0;

        // 3. Interactions: l'invio arriva per ultimo.
        (bool ok, ) = msg.sender.call{value: importo}("");
        if (!ok) revert InvioFallito();
    }
}
