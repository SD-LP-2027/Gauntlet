# Livello 3 – Il Buono firmato

## La sfida

Il contratto custodisce un fondo in ETH e paga i buoni firmati dal docente: chi presenta destinatario, importo e firma a `riscatta` fa partire il pagamento. Un buono da 0.0001 ether è già stato riscattato alla creazione della tua istanza, che ora ha 0.0009 ether.

**Obiettivo:** svuota l'istanza (deve restare meno di un buono, cioè meno di 0.0001 ether), poi consegnala a Gauntlet. Non hai la chiave del docente e non ti serve. Il codice è pubblico: chiediti che cosa dice davvero la firma, e che cosa non dice.

> Da qui in poi c'è la soluzione.

## L'attacco

Il docente firma solo `destinatario` e `importo`. Il contratto controlla che la firma sia autentica, ma non se è già stata usata. È un **riuso della firma** (signature replay).

| Passo | Azione | ETH nell'istanza |
|---|---|---|
| 0 | la fabbrica crea l'istanza con 0.001 ether | 0.0010 |
| 1 | la fabbrica riscatta il buono: la firma finisce nell'evento `BuonoRiscattato` | 0.0009 |
| 2 | lo studente legge dall'evento `destinatario`, `importo` e `firma` | 0.0009 |
| 3 | lo studente chiama `riscatta` con gli stessi dati (1° riuso) | 0.0008 |
| … | altri 8 riusi uguali (dal 2° al 9°) | da 0.0007 a 0 |

Un altro riuso fa revert con `"Invio fallito"`: la firma è ancora accettata, mancano solo gli ETH. Lo script di riferimento è `scripts/laboratorio/riusa-firma.ts`.

Gli ETH vanno sempre al destinatario del buono, non allo studente: cambiando destinatario o importo la firma non sarebbe più valida. Il danno è che il fondo paga dieci volte un buono emesso una volta sola.

I riusi possibili sono tre:

- **stesso contratto:** nessuno registra i buoni già pagati;
- **altro contratto:** il messaggio non contiene l'indirizzo del contratto, quindi la firma letta su un'istanza vale su tutte quelle con lo stesso firmatario;
- **altra catena:** il messaggio non contiene il `chainId`. È una conseguenza del messaggio firmato, non è provata dai test.

Riferimento: **SWC-121** (mancata protezione dal riuso delle firme).

## La firma malleabile

Una firma ECDSA è formata da `r`, `s` e `v`. `r` è la coordinata x di un punto della curva, e i punti con la stessa x sono due, uno opposto all'altro: `v` dice quale dei due usare. Se si sostituisce `s` con `n − s` (`n` è l'ordine della curva) e si inverte `v` (27 ↔ 28), si passa al punto opposto e i due cambi di segno si compensano: `ecrecover` restituisce lo stesso indirizzo. Chiunque può fare questo calcolo, senza la chiave privata.

Per ogni firma ne esiste quindi una seconda, valida ma con byte diversi. Per questo un registro basato sull'hash della firma non basterebbe: la seconda risulterebbe mai usata.

Riferimento: **SWC-117** (malleabilità della firma).

## La correzione

`BuonoCorretto` usa EIP-712. Il docente firma un **digest**, cioè l'hash che unisce:

- il **dominio**: nome (`Gauntlet Buoni`), versione (`1`), `chainId` e indirizzo del contratto. Dice dove vale la firma;
- il **buono**: tipo (`TIPO_BUONO`), `destinatario`, `importo`, `nonce` e `scadenza`. Dice che cosa è stato firmato.

`digest = keccak256("\x19\x01" ‖ hash del dominio ‖ hash del buono)`

Il contratto ricalcola il digest con il proprio indirizzo e il `chainId` attuale, poi lo segna in `usati` prima di pagare. Registra il digest e non la firma perché le due firme equivalenti di un buono hanno lo stesso digest.

| Attacco | Difesa | Errore |
|---|---|---|
| riuso sullo stesso contratto | registro `usati[digest]` | `BuonoGiaUsato` |
| riuso su un altro contratto | indirizzo del contratto nel dominio | `FirmaNonValida` |
| riuso su un'altra catena (non provato dai test) | `chainId` nel dominio | `FirmaNonValida` |
| firma malleabile | `ECDSA.recover` rifiuta `s` alto; in più il digest è lo stesso | `ECDSAInvalidSignatureS` |
| uso di un vecchio buono | `scadenza` | `BuonoScaduto` |

Il `nonce` non è un contatore controllato dal contratto: serve a rendere diversi i digest di due buoni con gli stessi dati, così si possono riscattare entrambi.

## Pattern e lezioni

Lezione di riferimento per i pattern: **L7**.

| Pattern | Dove |
|---|---|
| Checks-Effects-Interactions | `BuonoCorretto.riscatta`: l'ordine controlli, stato, invio |
| Guard Check | i controlli iniziali di `BuonoCorretto.riscatta` e quello di `FabbricaBuono.creaIstanza` |
| Access Restriction | `FabbricaBuono`: modificatore `soloGauntlet` |
| Factory Creation | `FabbricaBuono.creaIstanza` |

Il legame con le lezioni su **replay e nonce**: una firma prova chi ha scritto un messaggio, non che il messaggio sia nuovo.

- **Transazioni Ethereum:** ogni account ha un nonce che cresce di uno a ogni transazione, quindi una transazione già eseguita non si può ripetere. Qui non protegge: ogni riuso è una transazione nuova dello studente, con un nonce nuovo. È il buono dentro la transazione a essere vecchio.
- **Autenticazione challenge-response:** chi verifica manda un nonce sempre diverso e l'altro lo firma, così una risposta intercettata non serve più. Nel buono il nonce lo sceglie invece chi firma, quindi il contratto deve ricordare i buoni già usati.
