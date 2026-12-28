# Il progetto

Gauntlet è una palestra per imparare ad attaccare e difendere gli smart contract: si attacca un contratto vero, su una blockchain locale, ed è un altro contratto a dire se l'attacco è riuscito.

Questo documento spiega cos'è Gauntlet e cosa fa. Per come è costruito c'è [architettura.md](architettura.md), per attacchi e difese [sicurezza.md](sicurezza.md), per i dati personali [privacy.md](privacy.md). Per installarlo c'è il [README](../README.md).

## Il problema

Uno smart contract custodisce denaro, è pubblico e, una volta pubblicato, di norma non si può correggere. Un errore che in un programma tradizionale si risolve con un aggiornamento, qui può costare tutti i fondi. Leggere questi errori non basta: per capirli bisogna provare a sfruttarli.

## L'idea

1. Il docente registra dei livelli, cioè contratti volutamente vulnerabili.
2. Lo studente crea una propria istanza del livello e la attacca, senza disturbare gli altri.
3. Lo studente consegna l'istanza. Gauntlet chiede al livello se è risolta.
4. Se lo è, lo studente riceve 100 punti e un attestato non trasferibile. Se non lo è, il tentativo resta registrato e si può riprovare.

Accanto ai livelli c'è una taglia: un premio di 1 ETH per il primo che trova una parola segreta. Esiste in due versioni. Nella prima un bot ruba il premio copiando la risposta dello studente, nella seconda lo stesso bot fallisce.

## Obiettivi

- Riprodurre attacchi reali su contratti piccoli e leggibili, e affiancare a ognuno la versione corretta.
- Far verificare le soluzioni a uno smart contract, senza un correttore umano.
- Costruire una piattaforma che resista ai suoi stessi utenti: chi usa Gauntlet è un attaccante per definizione.
- Applicare gli altri temi del corso: autenticazione senza password, design pattern, analisi statica, protezione dei dati personali.

## Perché una blockchain

- **La verifica è pubblica:** chiunque può leggere con quale regola una soluzione viene accettata.
- **Il premio è depositato:** gli ETH della taglia stanno nel contratto, quindi non dipendono da una promessa.
- **I risultati sono controllabili:** punti e attestati si leggono senza chiedere il permesso a nessuno.

Bisogna però fidarsi del docente, che sceglie quali livelli registrare. I limiti sono in [sicurezza.md](sicurezza.md#limiti-e-rischi-residui).

## Perimetro

Tutto gira su una rete locale Hardhat (chain ID 31337), con ETH senza valore e account di prova. Nessun contratto è su una rete pubblica: i livelli sono vulnerabili apposta e non devono custodire fondi veri. Sono fuori dal progetto anche oracoli esterni, layer 2 e database.

## I quattro livelli e la taglia

| Sfida | Obiettivo dello studente | L'errore del contratto | La correzione |
|---|---|---|---|
| [Il Caveau](livelli/caveau.md) | Svuotare un deposito con ETH di altri | Paga prima di aggiornare il saldo | Aggiornare il saldo prima di pagare |
| [La Lotteria](livelli/lotteria.md) | Indovinare un numero da 0 a 99 | Il numero si calcola da dati che tutti conoscono | Usare un blocco che al momento della giocata non esiste |
| [Il Buono firmato](livelli/buono.md) | Svuotare un fondo che paga buoni firmati | La firma non dice quante volte, dove e fino a quando vale | Firmare anche questi dati e ricordare i buoni già pagati |
| [Il Salvadanaio](livelli/salvadanaio.md) | Renderlo impossibile da rompere | La logica dipende dal saldo reale, con un'uguaglianza esatta | Tenere il conto dei versamenti in una variabile |
| [La Taglia](livelli/taglia.md) | Trovare la parola segreta e incassare il premio | La parola `private` è leggibile e la risposta viaggia in chiaro | Pubblicare prima un hash della risposta, poi la risposta |

Ogni scheda ha il testo della sfida, l'attacco passo per passo, la correzione e i collegamenti con le lezioni.

## Chi usa Gauntlet

| Ruolo | Cosa può fare |
|---|---|
| Studente | Creare istanze, consegnarle, giocare alle taglie, salvare o cancellare la propria matricola |
| Docente | Registrare, attivare e disattivare livelli, mettere in pausa Gauntlet, leggere l'elenco delle matricole |
| Bot | Solo nella demo: copia le transazioni in attesa verso le taglie e paga di più |

## Le pagine del sito

| Pagina | Contenuto |
|---|---|
| Accedi | Collegamento a MetaMask e firma della sfida di login |
| Panoramica | Punteggio, livelli risolti, posizione e ultime attività |
| Sfide | Testo dei livelli, creazione e consegna delle istanze |
| Profilo | Punti, attestati, matricola da salvare o cancellare |
| Taglia | Le due versioni affiancate, con il percorso impegna, rivela, ritira |
| Classifica | Ricostruita dagli eventi e confrontata con i punti nel contratto |
| Docente | Livelli, pausa ed elenco delle matricole. Compare solo a chi ha il ruolo |

Il nome della vulnerabilità compare solo dopo aver risolto il livello, per non svelare la soluzione.

## Test

| Area | Test | Cosa verificano | File |
|---|---|---|---|
| Gauntlet | 20 | Ruoli, istanze, consegne, punti doppi, pausa | `test/core/gauntlet.test.ts` |
| Attestato | 10 | Conio, blocco dei trasferimenti, lettura | `test/core/attestato.test.ts` |
| Il Caveau | 10 | Attacco riuscito, attacco respinto, wei forzato | `test/livelli/caveau.test.ts` |
| La Lotteria | 11 | Vittoria al primo colpo, finestra di riscossione | `test/livelli/lotteria.test.ts` |
| Il Buono firmato | 15 | Riuso, malleabilità, scadenza, altro contratto | `test/livelli/buono.test.ts` |
| Il Salvadanaio | 12 | Blocco con 1 wei, versione corretta, recupero | `test/livelli/salvadanaio.test.ts` |
| Taglia | 14 | Storage, front-running, commit-reveal, rischio residuo | `test/taglia/taglia.test.ts` |
| Flusso completo | 4 | Deploy e quattro livelli, fino a 400 punti | `test/e2e/flusso-completo.test.ts` |
| **Totale contratti** | **96** | | |
| Login | 10 | Firma, nonce usato o scaduto, dati non validi | `backend/test/auth.test.js` |
| Registro | 9 | Accessi, salvataggio, cancellazione, errori | `backend/test/registro.test.js` |
| **Totale backend** | **19** | | |

Per ogni vulnerabilità dei livelli ci sono due prove: l'attacco riesce sulla versione vulnerabile e fallisce su quella corretta. Il sito non ha test automatici: è stato provato a mano. I comandi sono nel [README](../README.md#test).

## Come si è lavorato

Il progetto è un lavoro svolto insieme da Lorenzo Lucio Ruocco e Pietro Coticella. Il metodo, con issue, pull request e revisione dell'altro, è in [CONTRIBUTING.md](../CONTRIBUTING.md).

## Sviluppi possibili

- Più firme per registrare un livello, così non basta un solo docente.
- Un oracolo di casualità verificabile per la Lotteria.
- Un database al posto del file del registro.
- Nuovi livelli scritti da altri studenti: basta una nuova fabbrica, senza toccare Gauntlet.
- La verifica di una soluzione senza rivelarla, con prove a conoscenza zero.

## Termini usati

| Termine | Significato |
|---|---|
| Attestato | Token non trasferibile che prova il superamento di un livello |
| Commit-reveal | Schema in due fasi: prima si pubblica un hash della risposta, poi la risposta |
| Deploy | Pubblicazione di un contratto sulla blockchain |
| Evento | Registrazione scritta nei log della blockchain, leggibile da fuori |
| Fabbrica | Contratto che crea le istanze di un livello e ne verifica la soluzione |
| Front-running | Copiare o anticipare una transazione altrui ancora in attesa, pagando di più |
| Istanza | Copia di un livello creata per un singolo studente |
| Mempool | Area in cui le transazioni aspettano, visibili a tutti, di entrare in un blocco |
| Nonce | Numero usato una volta sola, per impedire che un messaggio venga ripetuto |
| Reentrancy | Rientrare in una funzione prima che la chiamata precedente sia finita |
| Revert | Annullamento di una transazione: lo stato torna com'era prima |
| Sale | Valore casuale aggiunto a un dato prima dell'hash, per impedire di indovinarlo per tentativi |
| Soulbound | Si dice di un token legato per sempre a un indirizzo |
| Storage | Memoria permanente di un contratto. È pubblica anche se la variabile è `private` |
| Wei | L'unità più piccola: 1 ETH vale 10¹⁸ wei |
