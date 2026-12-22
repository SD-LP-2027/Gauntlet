# Livello 4 – Il Salvadanaio

## La sfida

Il Salvadanaio si riempie con `versa`, una quota da 0.0001 ether alla volta. Quando contiene 0.002 ether chiunque può chiamare `rompi`, e tutto il contenuto arriva a te, che sei il beneficiario. La tua istanza nasce già con 0.001 ether, cioè 10 quote su 20.

**Obiettivo:** questa volta non devi prendere gli ETH. Fai in modo che il Salvadanaio non si possa più rompere, poi consegna l'istanza a Gauntlet. Il codice è pubblico: leggi con attenzione quale condizione controlla `rompi`.

> Da qui in poi c'è la soluzione.

## L'attacco

`rompi` richiede `address(this).balance == OBIETTIVO`. Il contratto non ha `receive` né `fallback`, quindi sembra che il saldo cambi solo con `versa`, sempre di una quota. Non è vero: `selfdestruct(bersaglio)` accredita gli ETH al bersaglio **senza eseguire il suo codice**. Nessuna istruzione del bersaglio viene eseguita, quindi non c'è un punto in cui possa rifiutarli.

Il `Forzatore` fa solo questo, nel costruttore: basta il suo deploy con 1 wei. È la debolezza **SWC-132** (Unexpected Ether balance).

**Caso A: 1 wei subito, con 10 quote**

| Passo | Saldo | `versa` | `rompi` |
|---|---|---|---|
| istanza appena creata | 10 quote | riesce | "Obiettivo non raggiunto" |
| deploy del Forzatore | 10 quote + 1 wei (`verifica` è già `true`) | riesce | "Obiettivo non raggiunto" |
| dopo altre 9 `versa` | 19 quote + 1 wei | "Salvadanaio pieno" | "Obiettivo non raggiunto" |

La decima `versa` porterebbe il saldo a 20 quote + 1 wei, oltre l'obiettivo, e viene respinta: il saldo non è mai uguale a `OBIETTIVO`.

**Caso B: 1 wei a salvadanaio pieno, con 20 quote**

| Passo | Saldo | `versa` | `rompi` |
|---|---|---|---|
| dopo 10 `versa` | 20 quote | "Salvadanaio pieno" | riuscirebbe |
| deploy del Forzatore | 20 quote + 1 wei | "Salvadanaio pieno" | "Obiettivo non raggiunto" |

**Quando il blocco è irreversibile.** In entrambi i casi, con le sole funzioni del contratto il Salvadanaio non potrà mai essere rotto. C'è però una differenza:

- se il saldo **supera** `OBIETTIVO` (caso B) il blocco è irreversibile: solo `rompi` fa uscire ETH, e non può più riuscire;
- se il saldo è **ancora sotto** l'obiettivo (caso A), `versa` non può ripararlo, ma qualcuno potrebbe forzare altri `QUOTA - 1` wei e farlo tornare un multiplo esatto di `QUOTA`.

L'attaccante non ruba nulla: è un blocco dei fondi (denial of service), che costa 1 wei più il gas.

Altri due modi di forzare ETH: inviarli a un indirizzo precalcolato prima che il contratto venga creato lì, oppure indicare il contratto come destinatario della ricompensa del blocco.

## Prima e dopo Cancun (EIP-6780)

- **Prima:** `selfdestruct` trasferiva tutti gli ETH al bersaglio e cancellava codice e storage del contratto. È la semantica descritta nelle slide.
- **Da marzo 2024 (Cancun):** trasferisce ancora tutti gli ETH, ma cancella il contratto **solo se** è eseguito nella stessa transazione in cui il contratto è stato creato. Altrimenti codice e storage restano.
- **Perché l'attacco funziona ancora:** serve solo il trasferimento degli ETH, che non è cambiato.
- **Il Forzatore rientra nell'eccezione:** chiama `selfdestruct` nel costruttore, quindi nella stessa transazione che lo crea. Per questo non lascia codice sulla catena, e un test lo controlla.

Il compilatore avvisa che `selfdestruct` è deprecato: è previsto, ed è l'unico avviso ammesso nel progetto.

## La correzione

`SalvadanaioCorretto` tiene il conto da solo, in `totaleVersato`, che cambia solo nel costruttore, in `versa` e in `rompi`. Gli ETH forzati aumentano il saldo reale ma non il conto.

| Problema | Difesa |
|---|---|
| Il saldo reale può essere cambiato da chiunque | Contabilità interna: `versa` e `rompi` guardano solo `totaleVersato` |
| L'uguaglianza stretta fallisce se il totale salta oltre l'obiettivo | `totaleVersato >= OBIETTIVO` |
| Gli ETH forzati resterebbero bloccati nel contratto | `recuperaEccedenza`: il beneficiario ritira `address(this).balance - totaleVersato` |

La difesa principale è la prima. Il solo `>=` applicato ad `address(this).balance` non basterebbe: nel caso A `versa` si fermerebbe comunque a 19 quote + 1 wei, sotto l'obiettivo.

`rompi` invia solo l'importo contabilizzato; l'eccedenza resta nel contratto finché il beneficiario non la recupera. In `recuperaEccedenza` si legge ancora `address(this).balance`, ma nessuna decisione di `versa` o `rompi` dipende da quel valore.

## Pattern e slide

Lezione di riferimento: **L7**.

| Pattern | Dove |
|---|---|
| Checks-Effects-Interactions | `SalvadanaioCorretto.rompi`: l'ordine controlli, stato, invio |
| Guard Check | i controlli iniziali di `versa`, `rompi` e `recuperaEccedenza` in `SalvadanaioCorretto` e di `FabbricaSalvadanaio.creaIstanza` |
| Access Restriction | `FabbricaSalvadanaio`: modificatore `soloGauntlet`; `SalvadanaioCorretto.recuperaEccedenza`: solo il beneficiario |
| Factory Creation | `FabbricaSalvadanaio.creaIstanza` |

Il `Forzatore` è un attacco, non un pattern.
