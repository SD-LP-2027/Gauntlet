# Livello 2 – La Lotteria

Vulnerabilità: **casualità prevedibile**. File del livello: `contracts/livelli/lotteria/Lotteria.sol` e `contracts/livelli/lotteria/FabbricaLotteria.sol`. Soluzione: `contracts/laboratorio/lotteria/LadroLotteria.sol`. Correzione: `contracts/laboratorio/lotteria/LotteriaCorretta.sol`. Test: `test/livelli/lotteria.test.ts`.

## La sfida

> La Lotteria ha un montepremi di 0.001 ether. Ogni giocata costa 0.0001 ether (`PUNTATA`): scegli un numero da 0 a 99 e chiama `gioca(numero)`. Se il tuo numero è uguale a quello estratto, la Lotteria ti manda tutto il suo saldo.
>
> Una probabilità su cento? Leggi bene come viene estratto il numero. **Obiettivo:** svuota la Lotteria, cioè porta il suo saldo a 0. Poi consegna l'istanza a Gauntlet.

## L'attacco

La Lotteria estrae il numero così:

```solidity
uint256 estratto = uint256(keccak256(abi.encodePacked(
    blockhash(block.number - 1), block.timestamp, msg.sender))) % 100;
```

Sembra casuale, ma ognuno dei tre ingredienti è noto a un altro contratto che chiama `gioca` **nella stessa transazione**:

- `blockhash(block.number - 1)`: l'hash del blocco precedente è già scritto sulla blockchain. Durante la transazione `block.number` è lo stesso per tutti i contratti chiamati, quindi anche il "blocco precedente" è lo stesso.
- `block.timestamp`: è un valore del blocco in cui la transazione viene inclusa, uguale per ogni contratto chiamato in quella transazione.
- `msg.sender`: se a chiamare `gioca` è un contratto, per la Lotteria `msg.sender` è l'indirizzo di quel contratto, che il contratto stesso conosce come `address(this)`.

`LadroLotteria` fa quindi lo stesso calcolo, con `address(this)` al posto di `msg.sender`, e chiama subito `gioca` con il numero ottenuto:

```solidity
function attacca(Lotteria lotteria) external payable {
    uint256 estratto = uint256(keccak256(abi.encodePacked(
        blockhash(block.number - 1), block.timestamp, address(this)))) % 100;
    lotteria.gioca{value: msg.value}(estratto);
}
```

Vince al primo tentativo: la Lotteria invia al ladro tutto il saldo (montepremi più la puntata appena pagata), che arriva nella sua `receive()`. Il saldo dell'istanza va a 0 e `FabbricaLotteria.verifica` diventa `true`.

Nota: un account normale (non un contratto) non può fare lo stesso in modo sicuro, perché quando firma la transazione non sa in quale blocco verrà inclusa. Il trucco funziona perché il calcolo avviene **dentro** la stessa transazione.

## Caso reale: SmartBillions (2017)

SmartBillions era una lotteria su Ethereum che, nell'ottobre 2017, aveva sfidato pubblicamente chiunque a violarla. Il contratto estraeva il risultato da `blockhash` di un blocco passato, ma non teneva conto che `blockhash` restituisce 0 per i blocchi più vecchi degli ultimi 256. Un attaccante ha giocato e ha aspettato più di 256 blocchi prima di riscuotere: il "numero casuale" era diventato calcolabile in anticipo (l'hash valeva 0). Sono stati sottratti circa 400 ETH prima che i gestori ritirassero i fondi.

È lo stesso errore di fondo della Lotteria: usare come casualità dati che l'attaccante può conoscere prima di decidere. Ed è anche il motivo per cui la correzione qui sotto ha una scadenza a 256 blocchi.

## La correzione: LotteriaCorretta

L'idea (pattern **Randomness**, block hash PRNG su un blocco futuro) è usare l'hash di un blocco che **non esiste ancora** quando il giocatore sceglie il numero. Il gioco si divide in due transazioni:

1. `gioca(numero)` paga la `PUNTATA` e salva `{numero, blocco}` in `giocate[msg.sender]`, dove `blocco` è il blocco della giocata.
2. `riscuoti()` estrae il numero con `blockhash(blocco + 1)` e `msg.sender`, cancella la giocata (prima di pagare, Checks-Effects-Interactions) e, se il numero è uguale, invia il saldo.

`riscuoti` è consentita solo nella finestra **da `blocco + 2` a `blocco + 256`**, altrimenti fa revert `GiocataScaduta`:

- **non prima di `blocco + 2`**: `blockhash` di un blocco non ancora concluso restituisce 0. Al blocco della giocata e al blocco `blocco + 1` l'hash di `blocco + 1` non è ancora disponibile. Per questo il trucco del ladro non funziona: nella stessa transazione di `gioca` (o subito dopo) non c'è ancora nulla da calcolare, e quando l'hash di `blocco + 1` diventa noto il numero è già stato scelto e salvato.
- **non dopo `blocco + 256`**: la EVM ricorda solo gli hash degli ultimi 256 blocchi; per quelli più vecchi `blockhash` restituisce 0. Senza questo limite un giocatore potrebbe aspettare, conoscere in anticipo il risultato (calcolato con hash 0) e scegliere il numero giusto: è proprio l'errore di SmartBillions.

`msg.sender` resta nella formula perché giocatori diversi nello stesso blocco ottengano numeri diversi.

## Rischio residuo

Anche l'hash di un blocco futuro **non è casualità perfetta**:

- **chi produce il blocco `blocco + 1` può influenzarlo**: conosce l'hash prima di pubblicare il blocco. Cambiando quali transazioni include o il loro ordine ottiene hash diversi e può provare finché il risultato gli conviene (per esempio perché sta giocando anche lui); oppure può non pubblicare il blocco e rinunciare alla sua ricompensa. Se il montepremi vale più della ricompensa, conviene.
- una volta prodotto `blocco + 1`, il risultato è noto a tutti: va bene solo perché a quel punto il numero non si può più cambiare.

Per una lotteria con premi reali, in produzione si usa un **oracolo** di casualità verificabile (per esempio Chainlink VRF), che fornisce un numero casuale con una prova crittografica che nessuno lo ha manipolato. Gli oracoli sono fuori dallo scope di questo progetto: qui sono solo citati.

## Pattern e slide

- **Randomness** (L7, Design pattern, p. ~222–227): block hash PRNG e oracolo. `LotteriaCorretta` usa il block hash di un blocco futuro; l'oracolo è la soluzione di produzione.
- **Dipendenza dal timestamp** (p. ~128): `block.timestamp` non è una fonte di casualità, perché è uguale per tutti i contratti della stessa transazione e chi produce il blocco ha un certo margine nello sceglierlo.
- **Guard Check** (L7): controlli su `PUNTATA` e sulla finestra di blocchi in `LotteriaCorretta`; controllo dell'importo in `FabbricaLotteria.creaIstanza`.
- **Checks-Effects-Interactions** (L7): in `riscuoti` la giocata si cancella prima di inviare gli ETH.
- **Factory Creation** e **Access Restriction** (L7): `FabbricaLotteria` crea le istanze e solo Gauntlet può chiamare `creaIstanza`.
