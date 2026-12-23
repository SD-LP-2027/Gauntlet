// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {ILivello} from "../interfaces/ILivello.sol";
import {Attestato} from "./Attestato.sol";

/// @title Gauntlet
/// @notice Cuore della piattaforma: il docente registra i livelli, lo studente crea la propria
///         istanza di un livello e la consegna; Gauntlet chiede alla fabbrica del livello se
///         l'attacco è riuscito e, alla prima risoluzione, assegna punti e attestato.
/// @dev Gli utenti sono attaccanti per definizione: per questo Gauntlet usa controllo dei ruoli,
///      pausa di emergenza, protezione dalla reentrancy e l'ordine checks-effects-interactions.
///      Non ci sono cicli: la classifica si ricostruisce dagli eventi.
contract Gauntlet is AccessControl, Pausable, ReentrancyGuard {
    /// @notice Identificatore del ruolo docente: registra i livelli e gestisce la pausa.
    bytes32 public constant DOCENTE = keccak256("DOCENTE");

    // Un livello registrato: la fabbrica che crea e verifica le istanze e se è attivo.
    struct Livello {
        ILivello fabbrica;
        bool attivo;
    }

    // Un'istanza creata tramite Gauntlet: a chi appartiene, di quale livello è e se è già stata
    // consegnata con successo.
    struct Istanza {
        address studente;
        uint256 idLivello;
        bool consegnata;
    }

    /// @notice Contratto degli attestati: Gauntlet deve avere il suo ruolo CONIATORE.
    Attestato public immutable attestato;

    /// @notice Livelli registrati; l'id di un livello è il suo indice in questo array.
    Livello[] public livelli; // id = indice

    /// @notice Dati di ogni istanza creata tramite Gauntlet (studente 0 = istanza sconosciuta).
    mapping(address istanza => Istanza) public istanze;

    /// @notice true se lo studente ha già risolto il livello almeno una volta.
    mapping(address studente => mapping(uint256 idLivello => bool)) public risolto;

    /// @notice Punti totali di ogni studente.
    mapping(address studente => uint256) public punteggio;

    /// @notice Emesso quando il docente registra un nuovo livello.
    /// @param idLivello Id assegnato al livello (indice in `livelli`).
    /// @param fabbrica Indirizzo della fabbrica del livello.
    /// @param nome Nome leggibile del livello, letto dalla fabbrica.
    event LivelloRegistrato(uint256 indexed idLivello, address fabbrica, string nome);

    /// @notice Emesso quando il docente attiva o disattiva un livello.
    /// @param idLivello Id del livello.
    /// @param attivo Nuovo stato del livello.
    event LivelloAttivato(uint256 indexed idLivello, bool attivo);

    /// @notice Emesso quando uno studente crea un'istanza di un livello.
    /// @param studente Studente a cui appartiene l'istanza.
    /// @param idLivello Id del livello.
    /// @param istanza Indirizzo dell'istanza creata dalla fabbrica.
    event IstanzaCreata(address indexed studente, uint256 indexed idLivello, address istanza);

    /// @notice Emesso quando una consegna va a buon fine.
    /// @param studente Studente che ha consegnato.
    /// @param idLivello Id del livello.
    /// @param istanza Indirizzo dell'istanza consegnata.
    /// @param punti Punti assegnati: 0 se lo studente aveva già risolto il livello.
    event ConsegnaRiuscita(address indexed studente, uint256 indexed idLivello, address istanza, uint256 punti);

    /// @notice Emesso quando si consegna un'istanza non ancora risolta.
    /// @param studente Studente che ha consegnato.
    /// @param idLivello Id del livello.
    /// @param istanza Indirizzo dell'istanza consegnata.
    event ConsegnaFallita(address indexed studente, uint256 indexed idLivello, address istanza);

    /// @notice Non esiste un livello con questo id.
    error LivelloInesistente();

    /// @notice Il livello esiste ma è disattivato.
    error LivelloNonAttivo();

    /// @notice L'indirizzo consegnato non è un'istanza creata tramite Gauntlet.
    error IstanzaSconosciuta();

    /// @notice L'istanza appartiene a un altro studente.
    error IstanzaNonTua();

    /// @notice L'istanza è già stata consegnata con successo.
    error IstanzaGiaConsegnata();

    /// @notice Salva il contratto Attestato e dà DEFAULT_ADMIN_ROLE e DOCENTE a chi fa il deploy.
    /// @dev Il ruolo CONIATORE su Attestato va dato a Gauntlet a parte (script di deploy o test).
    /// @param attestato_ Contratto degli attestati.
    constructor(Attestato attestato_) {
        attestato = attestato_;
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(DOCENTE, msg.sender);
    }

    // PATTERN: Access Restriction (L7)
    /// @notice Registra la fabbrica di un nuovo livello, che parte già attivo. Solo DOCENTE.
    /// @param fabbrica Fabbrica del livello (implementa ILivello).
    /// @return idLivello Id assegnato al livello, cioè il suo indice in `livelli`.
    function registraLivello(ILivello fabbrica) external onlyRole(DOCENTE) returns (uint256 idLivello) {
        idLivello = livelli.length;
        livelli.push(Livello(fabbrica, true));
        emit LivelloRegistrato(idLivello, address(fabbrica), fabbrica.nome());
    }

    // PATTERN: Access Restriction (L7)
    /// @notice Attiva o disattiva un livello. Solo DOCENTE.
    /// @dev Fa revert con LivelloInesistente se l'id non esiste.
    /// @param idLivello Id del livello.
    /// @param attivo true per attivarlo, false per disattivarlo.
    function impostaAttivo(uint256 idLivello, bool attivo) external onlyRole(DOCENTE) {
        // PATTERN: Guard Check (L7)
        if (idLivello >= livelli.length) revert LivelloInesistente();

        livelli[idLivello].attivo = attivo;
        emit LivelloAttivato(idLivello, attivo);
    }

    // PATTERN: Emergency Stop (L7)
    /// @notice Crea un'istanza del livello `idLivello` per chi chiama, tramite la fabbrica.
    /// @dev msg.value viene inoltrato alla fabbrica, che controlla l'importo (ImportoErrato) e
    ///      tiene gli ETH. Bloccata quando il contratto è in pausa.
    /// @param idLivello Id del livello.
    /// @return Indirizzo dell'istanza creata.
    function creaIstanza(uint256 idLivello) external payable whenNotPaused nonReentrant returns (address) {
        // PATTERN: Guard Check (L7)
        if (idLivello >= livelli.length) revert LivelloInesistente();
        Livello storage livello = livelli[idLivello];
        if (!livello.attivo) revert LivelloNonAttivo();

        // PATTERN: Factory Creation (L7)
        // Gauntlet non crea l'istanza da sé: delega alla fabbrica del livello.
        address istanza = livello.fabbrica.creaIstanza{value: msg.value}(msg.sender);

        istanze[istanza] = Istanza(msg.sender, idLivello, false);
        emit IstanzaCreata(msg.sender, idLivello, istanza);
        return istanza;
    }

    // PATTERN: Emergency Stop (L7)
    /// @notice Consegna un'istanza: Gauntlet chiede alla fabbrica se è risolta. Se sì, alla prima
    ///         risoluzione del livello assegna punti e attestato; se no, registra il tentativo.
    /// @dev Una consegna fallita non fa revert (emette ConsegnaFallita) e lascia l'istanza non
    ///      consegnata, così lo studente può riprovare. Bloccata quando il contratto è in pausa.
    /// @param istanza Indirizzo dell'istanza da consegnare.
    /// @return risolta true se l'istanza è risolta, false altrimenti.
    function consegna(address istanza) external whenNotPaused nonReentrant returns (bool risolta) {
        // 1. PATTERN: Guard Check (L7)
        Istanza storage i = istanze[istanza];
        if (i.studente == address(0)) revert IstanzaSconosciuta();
        if (i.studente != msg.sender) revert IstanzaNonTua();
        // PATTERN: State Machine (L7)
        // Si può consegnare solo un'istanza nello stato "non consegnata".
        if (i.consegnata) revert IstanzaGiaConsegnata();

        uint256 id = i.idLivello;

        // 2. Chiamata view alla fabbrica: non può cambiare lo stato.
        bool ok = livelli[id].fabbrica.verifica(istanza, msg.sender);

        // 3. Istanza non risolta: si registra il tentativo con un evento, senza revert.
        if (!ok) {
            emit ConsegnaFallita(msg.sender, id, istanza);
            return false;
        }

        // PATTERN: Checks-Effects-Interactions (L7)
        // 4. Effects: tutto lo stato si aggiorna PRIMA di chiamare Attestato.
        // PATTERN: State Machine (L7)
        // L'istanza passa da "non consegnata" a "consegnata" e non torna più indietro.
        i.consegnata = true;
        uint256 puntiAssegnati = 0;
        bool primaVolta = false;
        if (!risolto[msg.sender][id]) {
            risolto[msg.sender][id] = true;
            puntiAssegnati = livelli[id].fabbrica.punti();
            punteggio[msg.sender] += puntiAssegnati;
            primaVolta = true;
        }

        // 5. Interactions: la chiamata esterna ad Attestato arriva per ultima.
        if (primaVolta) {
            // slither-disable-next-line unused-return Motivo: il tokenId non serve qui, si legge da attestatoDi; se il conio fallisce conia fa revert.
            attestato.conia(msg.sender, id);
        }
        emit ConsegnaRiuscita(msg.sender, id, istanza, puntiAssegnati);
        return true;
    }

    // PATTERN: Access Restriction (L7)
    // PATTERN: Emergency Stop (L7)
    /// @notice Mette in pausa creaIstanza e consegna. Solo DOCENTE.
    function pausa() external onlyRole(DOCENTE) {
        _pause();
    }

    // PATTERN: Access Restriction (L7)
    // PATTERN: Emergency Stop (L7)
    /// @notice Toglie la pausa e riabilita creaIstanza e consegna. Solo DOCENTE.
    function riprendi() external onlyRole(DOCENTE) {
        _unpause();
    }

    /// @notice Numero di livelli registrati (gli id vanno da 0 a numeroLivelli() - 1).
    /// @return Lunghezza dell'array `livelli`.
    function numeroLivelli() external view returns (uint256) {
        return livelli.length;
    }
}
