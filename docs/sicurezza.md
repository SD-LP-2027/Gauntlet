# Sicurezza

Chi usa Gauntlet è un attaccante per definizione. Questo documento spiega chi sono gli avversari, quali attacchi si mostrano, come si difende la piattaforma, cosa dice Slither e cosa resta scoperto.

I numeri di pagina si riferiscono al PDF della Lezione 7 del corso (L7), salvo dove è indicato.

## Modello di minaccia

**Beni da proteggere:** i fondi nei contratti, la correttezza di punti e attestati, i dati del registro, la disponibilità del servizio.

| Avversario | Cosa può fare |
|---|---|
| Studente malevolo | Chiamare ogni funzione pubblica, anche da contratti propri, e provare a ottenere punti senza risolvere |
| Bot | Leggere le transazioni in attesa, copiarle e pagare di più |
| Chi produce i blocchi | Scegliere l'ordine delle transazioni, ritardarle, influenzare l'hash del blocco |
| Attaccante di rete | Leggere, modificare e ripetere i messaggi (modello Dolev-Yao), ma non falsificare firme |
| Docente | Ha poteri amministrativi: è considerato **fidato** |

## Gli attacchi mostrati

Le vulnerabilità sono volute e stanno solo in `contracts/livelli` e, nella taglia, in `Cassaforte` e `TagliaIngenua`. Sono segnate nel codice con `VULNERABILITÀ INTENZIONALE`. Per ognuna un test mostra l'attacco riuscire e, sulla versione corretta, fallire.

| Sfida | Attacco | Correzione | Slide | Test |
|---|---|---|---|---|
| [Il Caveau](livelli/caveau.md) | Il ladro rientra in `preleva` prima che il suo saldo sia azzerato, 11 volte | Saldo azzerato prima dell'invio, più `nonReentrant` | p. 55-74, 168-171 | `test/livelli/caveau.test.ts` |
| [La Lotteria](livelli/lotteria.md) | Un contratto ripete il calcolo dell'estrazione nella stessa transazione | Hash di un blocco futuro, finestra di 256 blocchi | p. 128-132, 222-227 | `test/livelli/lotteria.test.ts` |
| [Il Buono firmato](livelli/buono.md) | La firma letta da un evento si riusa 9 volte; ne esiste anche una seconda equivalente | EIP-712, registro dei buoni usati, scadenza | L3 p. 266, L5 p. 44-45, L9 p. 375 | `test/livelli/buono.test.ts` |
| [Il Salvadanaio](livelli/salvadanaio.md) | `selfdestruct` forza 1 wei e l'uguaglianza esatta non torna più | Contabilità interna in `totaleVersato` | p. 90-95 | `test/livelli/salvadanaio.test.ts` |
| [Cassaforte](livelli/taglia.md) | La parola `private` si legge dallo slot 0 dello storage | Non salvare segreti in chiaro sulla catena | p. 228 | `test/taglia/taglia.test.ts` |
| [TagliaIngenua](livelli/taglia.md) | Il bot copia la risposta in attesa e paga una commissione più alta | Commit-reveal con indirizzo nell'hash e attesa di 3 blocchi | p. 120-122 | `test/taglia/taglia.test.ts` |

Per la Cassaforte non c'è una versione corretta nel repository: la parola deve potersi trovare, altrimenti la taglia non si vince. Il sorpasso del bot, con le transazioni ancora in attesa, si vede nella [demo](demo-taglia.md).

**Casi reali.** Nel giugno 2016 una reentrancy permise di sottrarre circa 3,6 milioni di ETH a [The DAO](https://www.gemini.com/en-GB/cryptopedia/the-dao-hack-makerdao). Nell'ottobre 2017 la lotteria [SmartBillions](https://securityboulevard.com/predicting-random-numbers-in-ethereum-smart-contracts/) perse circa 400 ETH per una casualità prevedibile.

## Come si difende la piattaforma

| Tentativo | Difesa | Esito | Test |
|---|---|---|---|
| Consegnare un contratto finto già "risolto" | Si accettano solo istanze create da Gauntlet | `IstanzaSconosciuta` | `gauntlet.test.ts` |
| Consegnare l'istanza di un altro | Gauntlet ricorda a chi appartiene ogni istanza | `IstanzaNonTua` | `gauntlet.test.ts`, `flusso-completo.test.ts` |
| Consegnare due volte la stessa istanza | Stato `consegnata`, che non torna indietro | `IstanzaGiaConsegnata` | `gauntlet.test.ts` |
| Prendere due volte i punti con due istanze | Mappa `risolto` per studente e livello | 0 punti, nessun nuovo attestato | `gauntlet.test.ts` |
| Rientrare durante la consegna | Checks-Effects-Interactions, `nonReentrant`, `_mint` al posto di `_safeMint` | Il destinatario dell'attestato non viene mai chiamato | `attestato.test.ts` |
| Creare istanze saltando Gauntlet | Modificatore `soloGauntlet` nelle fabbriche | `SoloGauntlet` | Test dei quattro livelli |
| Vendere o cedere un attestato | Controllo unico in `_update`, approvazioni vietate | `NonTrasferibile` | `attestato.test.ts` |
| Coniare un attestato a mano | Ruolo `CONIATORE` solo a Gauntlet, rinuncia dell'amministratore | Chiamata respinta | `attestato.test.ts`, `flusso-completo.test.ts` |
| Bloccare Caveau o Buono con 1 wei prima dell'attacco | Soglia al posto dell'uguaglianza a zero | La soluzione resta valida | `caveau.test.ts`, `buono.test.ts` |
| Usare le funzioni del docente | `onlyRole(DOCENTE)` | Chiamata respinta | `gauntlet.test.ts` |
| Riusare una firma di login | Nonce usa e getta con scadenza | Risposta 401 | `auth.test.js` |
| Leggere le matricole degli altri | Elenco riservato al docente, `/me` legato al token | Risposta 403 | `registro.test.js` |

Se emerge un problema il docente può mettere in pausa creazione e consegna con `pausa`.

**Un'eccezione dichiarata.** In `creaIstanza` l'ordine Checks-Effects-Interactions non si può rispettare: l'indirizzo dell'istanza si conosce solo dopo aver chiamato la fabbrica. Lì la protezione è `nonReentrant`, insieme al fatto che le fabbriche le registra il docente.

## Design pattern

Nel codice ogni pattern è segnato con un commento `// PATTERN: <nome> (L7)`. Il catalogo del corso è a p. 194-275.

| Pattern | Dove si trova | Slide |
|---|---|---|
| Access Restriction | Ruoli di `Gauntlet` e `Attestato`, `soloGauntlet` nelle fabbriche, `recuperaEccedenza` | p. 228-232 |
| Guard Check | Controlli iniziali di `consegna`, delle fabbriche, delle taglie e delle versioni corrette | p. 194-197 (catalogo) |
| Checks-Effects-Interactions | `consegna`, le versioni corrette dei livelli, `ritira` | p. 233-237 |
| State Machine | Istanza non consegnata, poi consegnata | p. 194-197 (catalogo) |
| Emergency Stop | `pausa` e `riprendi` | p. 254-260 |
| Factory Creation | Una fabbrica per ogni livello | p. 270-275 |
| Pull over Push | `ritira` nelle due taglie | p. 245-253 |
| Randomness | `LotteriaCorretta` | p. 222-227 |
| Commit-Reveal | `TagliaSicura` | p. 120-122 |

Il commit-reveal nelle slide è una contromisura al front-running, non un pattern del catalogo.

`LotteriaCorretta` usa l'hash di un blocco futuro ma non il numero segreto di una parte fidata, che le slide aggiungono: così non serve introdurre qualcuno di cui fidarsi, al prezzo del rischio indicato tra i [limiti](#limiti-e-rischi-residui).

## Report di Slither

[Slither](https://github.com/crytic/slither) 0.11.6 cerca schemi pericolosi senza eseguire il codice (p. 156-172). `npm run slither` analizza uno per uno i 23 file Solidity e salva gli output in [slither/](slither/).

**In sintesi:** `Attestato` non ha avvisi e `Gauntlet` ne ha uno, coperto da `nonReentrant`. Gli avvisi di gravità alta sono tutti sui livelli 1 e 2 e sul contratto che attacca la Lotteria, dove sono voluti: è la prova che lo strumento riconosce reentrancy, casualità debole e uguaglianze pericolose.

### Avvisi per contratto

Slither analizza anche i contratti importati, quindi lo stesso avviso può comparire in più file. La colonna "Propri" elenca solo quelli del contratto stesso.

| Contratto | Avvisi nel file | Propri |
|---|---|---|
| [Gauntlet](slither/Gauntlet.txt) | 1 | `reentrancy-benign` |
| [Attestato](slither/Attestato.txt) | 0 | Nessuno |
| [Caveau](slither/Caveau.txt) | 3 | `reentrancy-eth`, `reentrancy-events`, `low-level-calls` |
| [FabbricaCaveau](slither/FabbricaCaveau.txt) | 5 | `missing-zero-check`, `reentrancy-events` |
| [LadroCaveau](slither/LadroCaveau.txt) | 3 | Nessuno: vengono da `Caveau` |
| [CaveauCorretto](slither/CaveauCorretto.txt) | 1 | `low-level-calls` |
| [Lotteria](slither/Lotteria.txt) | 5 | `arbitrary-send-eth`, `weak-prng`, `incorrect-equality`, `timestamp`, `low-level-calls` |
| [FabbricaLotteria](slither/FabbricaLotteria.txt) | 7 | `incorrect-equality`, `missing-zero-check` |
| [LadroLotteria](slither/LadroLotteria.txt) | 6 | `weak-prng` |
| [LotteriaCorretta](slither/LotteriaCorretta.txt) | 1 | `low-level-calls` |
| [BuonoFirmato](slither/BuonoFirmato.txt) | 3 | `missing-zero-check` (2), `low-level-calls` |
| [FabbricaBuono](slither/FabbricaBuono.txt) | 6 | `missing-zero-check` (3) |
| [BuonoCorretto](slither/BuonoCorretto.txt) | 3 | `missing-zero-check`, `timestamp`, `low-level-calls` |
| [Salvadanaio](slither/Salvadanaio.txt) | 3 | `incorrect-equality`, `missing-zero-check`, `low-level-calls` |
| [FabbricaSalvadanaio](slither/FabbricaSalvadanaio.txt) | 4 | `missing-zero-check` |
| [Forzatore](slither/Forzatore.txt) | 0 | Nessuno. Il compilatore avvisa che `selfdestruct` è deprecato: è previsto |
| [SalvadanaioCorretto](slither/SalvadanaioCorretto.txt) | 3 | `missing-zero-check`, `low-level-calls` (2) |
| [Cassaforte](slither/Cassaforte.txt) | 1 | `immutable-states` |
| [TagliaIngenua](slither/TagliaIngenua.txt) | 2 | `low-level-calls` |
| [TagliaSicura](slither/TagliaSicura.txt) | 2 | `low-level-calls` |
| [LivelloFinto](slither/LivelloFinto.txt) | 2 | `locked-ether`, `missing-zero-check` |
| [ILivello](slither/ILivello.txt), [IstanzaFinta](slither/IstanzaFinta.txt) | 0 | Nessuno |

### Valutazione

| Rilevatore | Dove | Esito | Motivo |
|---|---|---|---|
| `reentrancy-eth` | `Caveau` | **Voluto** | È il livello 1 |
| `weak-prng`, `timestamp` | `Lotteria` | **Voluto** | È il livello 2 |
| `weak-prng` | `LadroLotteria` | **Voluto** | L'attaccante ripete lo stesso calcolo |
| `arbitrary-send-eth` | `Lotteria` | **Voluto** | Conseguenza dell'estrazione prevedibile |
| `incorrect-equality` | `Salvadanaio` | **Voluto** | È il livello 4 |
| `incorrect-equality` | `Lotteria` | Falso positivo | Confronta due numeri da 0 a 99, non un saldo |
| `incorrect-equality` | `FabbricaLotteria` | Reale, accettato | 1 wei forzato può far fallire la verifica: è tra i [limiti](#limiti-e-rischi-residui) |
| `reentrancy-benign` | `Gauntlet` | Accettato | In `creaIstanza`; coperto da `nonReentrant` |
| `reentrancy-events` | `Caveau` | **Voluto** | Stessa causa del livello 1 |
| `reentrancy-events` | `FabbricaCaveau` | Accettato | L'evento segue una chiamata a un contratto appena creato dalla fabbrica, che non può rientrare |
| `timestamp` | `BuonoCorretto` | Accettato | Serve per la scadenza: pochi secondi di differenza non contano |
| `missing-zero-check` | Costruttori | Accettato | Gli indirizzi li passano lo script di deploy e Gauntlet |
| `missing-zero-check` | `BuonoFirmato.riscatta` | Accettato | Il destinatario è dentro il messaggio firmato |
| `low-level-calls` | Invii di ETH | Informativo | L'esito della `call` è sempre controllato |
| `immutable-states` | `Cassaforte` | **Voluto** | La parola deve stare nello storage per poter essere letta |
| `locked-ether` | `LivelloFinto` | Accettato | Contratto usato solo nei test |

### Avvisi silenziati

Sei falsi positivi sono silenziati con `slither-disable-next-line`, ognuno con il motivo scritto accanto:

| Contratto | Rilevatore | Motivo |
|---|---|---|
| `Gauntlet` | `unused-return` | L'id dell'attestato non serve lì: si legge da `attestatoDi` |
| `BuonoCorretto` | `arbitrary-send-eth` | Il destinatario è scritto nel buono firmato |
| `LotteriaCorretta` | `incorrect-equality` (2) | Un confronto tra numeri da 0 a 99 e uno che vuol dire "nessuna giocata" |
| `LotteriaCorretta` | `weak-prng` | Correzione didattica: il rischio che resta è dichiarato |
| `SalvadanaioCorretto` | `incorrect-equality` | Rifiuta solo una chiamata inutile |

### Cosa Slither non vede

Non segnala il riuso della firma del livello 3 né il front-running di `TagliaIngenua`. Sono errori di logica, non schemi riconoscibili nel codice: l'analisi statica aiuta, ma non sostituisce il ragionamento sull'attaccante.

## Limiti e rischi residui

| Limite | Conseguenza | Perché si accetta, o rimedio |
|---|---|---|
| Il docente è fidato | Può registrare un livello finto che dice sempre "risolto" e far ottenere punti e attestati senza una sfida vera | La registrazione è pubblica e visibile negli eventi. Rimedio: più firme per registrare un livello |
| Un altro può risolvere l'istanza | `verifica` guarda lo stato dell'istanza, non chi l'ha attaccata | Vale anche per i compiti a casa. Solo il proprietario può comunque consegnare |
| ETH forzati tra attacco e consegna | Un estraneo può far fallire la verifica. Nella Lotteria basta 1 wei | Danno limitato: si crea una nuova istanza da 0.001 ETH |
| Rivelazione troppo lenta | Se la `rivela` resta in attesa 3 blocchi o più, il bot può vincere anche su `TagliaSicura`. Un test lo mostra | Attesa più lunga o commissione adeguata |
| Il commit-reveal non ferma chi sa già la parola | Chi si era già impegnato con la parola giusta può passare davanti | È corretto così: protegge da chi copia, non da chi ha risolto |
| Casualità di `LotteriaCorretta` | Influenzabile da chi produce il blocco | In produzione: oracolo di casualità verificabile |
| Sfida di login sostituibile | Chiunque può chiedere una sfida per l'indirizzo di un altro e annullare il suo login in corso | Non dà accesso. Rimedio: più sfide valide per indirizzo |
| Matricola non verificata | Uno studente può inserirne una non sua, o già usata | Rimedio: controllo con i dati dell'ateneo |
| Scritture contemporanee | Due salvataggi insieme possono far perdere una riga del registro | Accettabile in locale. Rimedio: un database |
| Uscita solo lato sito | Esci cancella il token dal browser, ma il server lo accetta fino alla scadenza | Durata breve, 1 ora. Rimedio: una rotta di uscita |
| Comunicazione in HTTP | Su una rete vera token e matricole viaggerebbero in chiaro | Tutto resta sul computer locale. Rimedio: HTTPS |
| Chiavi di prova pubbliche | Chiunque può usare gli account di Hardhat | Valgono solo in locale: non usarli mai con ETH veri |

I limiti dei contratti sono descritti anche in [interfacce.md](interfacce.md#12-limiti-noti), quelli della taglia in [livelli/taglia.md](livelli/taglia.md#rischi-residui).
