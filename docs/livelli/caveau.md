# Livello 1 – Il Caveau

## La sfida

Il Caveau custodisce gli ETH di chi li deposita: con `deposita` versi, con `preleva` riprendi tutto il tuo saldo. Nella tua istanza ci sono già 0.001 ether, che non sono tuoi.

**Obiettivo:** svuota il Caveau (deve restare meno di 0.0001 ether), poi consegna l'istanza a Gauntlet. Il codice è pubblico: leggi con attenzione cosa fa `preleva`, e in quale ordine.

> Da qui in poi c'è la soluzione.

## L'attacco

`preleva` legge il saldo di chi chiama, invia gli ETH con `call` e **solo dopo** azzera `saldi`. Se chi riceve è un contratto, la `call` esegue la sua funzione `receive`, che può richiamare `preleva`: il saldo registrato è ancora quello di prima, quindi il Caveau paga di nuovo. È una **reentrancy**.

Il ladro (`LadroCaveau`) deposita 0.0001 ether e rientra finché nel Caveau ne restano almeno altrettanti:

| Passo | Chiamata | ETH nel Caveau | `saldi[ladro]` |
|---|---|---|---|
| 0 | situazione iniziale | 0.0010 | 0 |
| 1 | studente → `ladro.attacca()` con 0.0001 ether | 0.0010 | 0 |
| 2 | ladro → `caveau.deposita()` con 0.0001 ether | 0.0011 | 0.0001 |
| 3 | ladro → `caveau.preleva()` (1ª) | 0.0011 | 0.0001 |
| 4 | Caveau → `ladro.receive()` con 0.0001 ether | 0.0010 | 0.0001 |
| 5 | ladro → `caveau.preleva()` (2ª, dentro la 1ª) | 0.0010 | 0.0001 |
| 6 | Caveau → `ladro.receive()` con 0.0001 ether | 0.0009 | 0.0001 |
| … | altri 8 giri uguali (dalla 3ª alla 10ª `preleva`) | da 0.0009 a 0.0001 | 0.0001 |
| 23 | ladro → `caveau.preleva()` (11ª) | 0.0001 | 0.0001 |
| 24 | Caveau → `ladro.receive()` con 0.0001 ether: il Caveau è vuoto, non rientra più | 0 | 0.0001 |
| 25 | le 11 `preleva` si chiudono a ritroso, dalla 11ª alla 1ª: ognuna azzera `saldi[ladro]` ed emette `Prelievo` | 0 | 0 |

Alla fine il ladro ha 0.0011 ether: i suoi 0.0001 più i 0.001 della fabbrica, che in `saldi` risultano ancora ma non ci sono più.

## Caso reale: The DAO

Il 17 giugno 2016 un attaccante sottrasse circa 3,6 milioni di ETH a The DAO, un fondo di investimento gestito da smart contract. La causa era la stessa: un prelievo che inviava gli ETH prima di aggiornare il saldo. La risposta fu l'hard fork del 20 luglio 2016, da cui nacque la separazione tra Ethereum ed Ethereum Classic.

## La correzione

`CaveauCorretto` ha due difese:

- **Checks-effects-interactions:** `preleva` controlla il saldo, lo azzera e solo alla fine invia gli ETH. Chi rientra trova il saldo già a 0. Basterebbe già questo contro l'attacco.
- **ReentrancyGuard:** `nonReentrant` respinge ogni chiamata a `preleva` che arriva mentre un'altra è in corso. È una difesa in più, utile se un domani qualcuno sbagliasse l'ordine delle istruzioni.

Contro lo stesso ladro, il rientro viene respinto da `nonReentrant`, quindi `receive` fallisce e la `call` restituisce `ok = false`. `preleva` fa allora revert con `InvioFallito` e si annulla tutta la transazione, compreso il deposito del ladro: nel Caveau restano 0.001 ether.

## Pattern e slide

Lezione di riferimento: **L7**.

| Pattern | Dove |
|---|---|
| Checks-Effects-Interactions | `CaveauCorretto.preleva`: l'ordine controlli, stato, invio |
| Guard Check | i controlli iniziali di `CaveauCorretto.preleva`, `FabbricaCaveau.creaIstanza` e `LadroCaveau.attacca` |
| Access Restriction | `FabbricaCaveau`: modificatore `soloGauntlet` |
| Factory Creation | `FabbricaCaveau.creaIstanza` |

Guard Check e Checks-Effects-Interactions sono diversi: il primo è un controllo, il secondo è un ordine. Anche il Caveau vulnerabile controlla che il saldo sia maggiore di 0, ma il controllo passa a ogni rientro perché l'ordine è sbagliato.

Esercizio dello scritto collegato: **EtherStore**.
