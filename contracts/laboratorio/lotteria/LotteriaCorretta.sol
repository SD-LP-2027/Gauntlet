// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

// PATTERN: Randomness (L7)
/// @title Lotteria corretta
/// @notice Versione corretta della Lotteria: il numero si estrae dal block hash di un blocco
///         che, al momento della giocata, non esiste ancora.
/// @dev Si gioca in due transazioni: gioca salva numero e blocco; riscuoti, da blocco + 2 a
///      blocco + 256, estrae con blockhash(blocco + 1). Rischio residuo: chi produce il blocco
///      blocco + 1 può ancora influenzarne l'hash; in produzione si userebbe un oracolo.
contract LotteriaCorretta {
    /// @notice Importo da pagare per ogni giocata.
    uint256 public constant PUNTATA = 0.0001 ether;

    // Una giocata salvata: il numero scelto e il blocco in cui è stata fatta.
    struct Scommessa {
        uint256 numero;
        uint256 blocco;
    }

    /// @notice Giocata in attesa di ogni giocatore (blocco = 0 vuol dire nessuna giocata).
    mapping(address giocatore => Scommessa) public giocate;

    /// @notice Emesso quando un giocatore salva una giocata.
    /// @param chi Chi ha giocato.
    /// @param numero Numero scelto dal giocatore.
    /// @param blocco Blocco in cui è stata fatta la giocata.
    event Giocata(address indexed chi, uint256 numero, uint256 blocco);

    /// @notice Emesso quando un giocatore riscuote la sua giocata.
    /// @param chi Chi ha riscosso.
    /// @param numero Numero scelto dal giocatore.
    /// @param estratto Numero estratto.
    event Estrazione(address indexed chi, uint256 numero, uint256 estratto);

    /// @notice Si riscuote fuori dalla finestra consentita: prima di blocco + 2 o dopo blocco + 256.
    error GiocataScaduta();

    /// @notice msg.value è diverso da PUNTATA.
    error PuntataErrata();

    /// @notice Chi chiama riscuoti non ha una giocata salvata.
    error NessunaGiocata();

    /// @notice L'invio del premio non è riuscito.
    error InvioFallito();

    /// @notice Crea la lotteria: gli ETH inviati sono il montepremi.
    constructor() payable {}

    /// @notice Salva la giocata di chi chiama, pagando esattamente PUNTATA.
    ///         Una nuova giocata sostituisce quella precedente.
    /// @param numero Numero scelto dal giocatore, da 0 a 99.
    function gioca(uint256 numero) external payable {
        // PATTERN: Guard Check (L7)
        if (msg.value != PUNTATA) revert PuntataErrata();

        giocate[msg.sender] = Scommessa(numero, block.number);
        emit Giocata(msg.sender, numero, block.number);
    }

    /// @notice Estrae il numero della giocata di chi chiama e, se è uguale a quello scelto,
    ///         invia tutto il saldo. Si può chiamare da blocco + 2 a blocco + 256.
    function riscuoti() external {
        Scommessa memory scommessa = giocate[msg.sender];

        // PATTERN: Guard Check (L7)
        // slither-disable-next-line incorrect-equality Motivo: blocco == 0 vuol dire solo "nessuna giocata salvata", non dipende dal saldo.
        if (scommessa.blocco == 0) revert NessunaGiocata();
        if (block.number < scommessa.blocco + 2 || block.number > scommessa.blocco + 256) {
            revert GiocataScaduta();
        }

        // PATTERN: Randomness (L7)
        // Block hash PRNG su un blocco futuro: blocco + 1 non esisteva quando si è giocato.
        // slither-disable-next-line weak-prng Motivo: correzione didattica con blocco futuro; il rischio residuo è dichiarato in docs/livelli/lotteria.md.
        uint256 estratto = uint256(keccak256(abi.encodePacked(
            blockhash(scommessa.blocco + 1), msg.sender))) % 100;

        // PATTERN: Checks-Effects-Interactions (L7)
        // Effects: la giocata si cancella prima di pagare, così non si può riscuotere due volte.
        delete giocate[msg.sender];
        emit Estrazione(msg.sender, scommessa.numero, estratto);

        // Interactions: l'invio di ETH è l'ultima cosa.
        // slither-disable-next-line incorrect-equality Motivo: confronto tra due numeri da 0 a 99, non con un saldo.
        if (estratto == scommessa.numero) {
            (bool ok, ) = msg.sender.call{value: address(this).balance}("");
            if (!ok) revert InvioFallito();
        }
    }
}
