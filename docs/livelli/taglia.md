# La Taglia e la Cassaforte

Vulnerabilità: **dato privato leggibile dallo storage** (Cassaforte) e **front-running** (TagliaIngenua). File: `contracts/taglia/Cassaforte.sol` e `contracts/taglia/TagliaIngenua.sol`. Soluzione della Cassaforte: `scripts/laboratorio/leggi-storage.ts`. Correzione del front-running: `contracts/taglia/TagliaSicura.sol`. Test: `test/taglia/taglia.test.ts`.

La taglia non è un livello di Gauntlet: è un contratto separato e non assegna attestati.

## La sfida

> La Cassaforte custodisce una parola segreta, dichiarata `private`. Due taglie da 1 ether ciascuna, `TagliaIngenua` e `TagliaSicura`, pagano chi trova la parola: la Cassaforte la controlla con `eGiusta(parola)`.
>
> **Obiettivo:** trova la parola e vinci la taglia. Poi ritira il premio con `ritira()`.

Le due taglie usano la stessa Cassaforte. Su `TagliaIngenua` basta chiamare `rispondi(parola)`; su `TagliaSicura` si gioca in due transazioni, `impegna` e poi `rivela`.

## Perché private non è segreto

`private` vuol dire solo due cose: gli altri contratti non possono leggere la variabile e il compilatore non crea una funzione per leggerla. Non nasconde il dato.

Lo storage di un contratto è scritto sulla blockchain, e la blockchain è pubblica: ogni nodo ne ha una copia completa. Le variabili di stato stanno in "slot" da 32 byte numerati da 0, nell'ordine in cui sono dichiarate. `parolaSegreta` è la prima e unica variabile della Cassaforte, quindi sta nello **slot 0**.

Chiunque può chiedere a un nodo il contenuto di uno slot con la chiamata JSON-RPC `eth_getStorageAt(indirizzo, slot)`. È quello che fa `scripts/laboratorio/leggi-storage.ts`:

```ts
export async function leggiParolaSegreta(ethers: HardhatEthers, indirizzo: string): Promise<string> {
  // In ethers 6 getStorage chiama eth_getStorageAt.
  return ethers.provider.getStorage(indirizzo, 0);
}
```

Il risultato è la parola in esadecimale (32 byte): passata a `eGiusta` dà `true`. Anche senza `eth_getStorageAt`, la parola si poteva leggere nei dati della transazione di deploy della Cassaforte, che sono pubblici come tutte le transazioni.

Conclusione: su una blockchain pubblica non si salva in chiaro niente che debba restare segreto.

## Cos'è il front-running

Una transazione inviata non entra subito in un blocco: resta per un po' **in attesa** (nella mempool), e chiunque osservi la rete ne vede il contenuto, compresi i parametri della funzione chiamata.

Chi produce il blocco sceglie quali transazioni includere e in che ordine, e di solito mette prima quelle che pagano una commissione più alta. Un bot che sorveglia le transazioni in attesa può quindi:

1. vedere una transazione che, se eseguita, guadagna qualcosa;
2. copiarne i parametri in una transazione sua;
3. inviarla con una commissione più alta, così viene inclusa **prima** dell'originale.

Questo è il front-running: l'altro arriva primo con la tua idea.

## L'attacco a TagliaIngenua

`rispondi(parola)` dà la vittoria al primo che invia la parola giusta:

```solidity
if (vincitore != address(0)) revert TagliaGiaVinta();
if (!cassaforte.eGiusta(parola)) revert RispostaSbagliata();
// ...
vincitore = msg.sender;
```

Lo studente trova la parola e invia `rispondi(parola)`. La parola però viaggia in chiaro nella transazione in attesa. Il bot la legge, invia la stessa `rispondi(parola)` con una commissione più alta e viene incluso prima: diventa lui il vincitore. Quando la transazione dello studente viene eseguita, fa revert con `TagliaGiaVinta`.

Il bot non deve nemmeno sapere cosa sta facendo: gli basta simulare la transazione altrui, vedere che rende e copiarla. Il bot vero e la demo sono descritti in [docs/demo-taglia.md](../demo-taglia.md). Nei test, `TagliaGiaVinta` per il secondo che risponde giusto è proprio l'esito che lo studente vedrebbe dopo il furto.

## La correzione: commit-reveal in TagliaSicura

L'idea (pattern **Commit-Reveal**) è dividere la risposta in due transazioni, così la parola compare in chiaro solo quando non serve più a nessun altro.

1. **Impegno.** Lo studente calcola fuori dalla catena

   ```
   hashImpegno = keccak256(abi.encode(parola, sale, indirizzo dello studente))
   ```

   dove il `sale` è un valore casuale scelto da lui, e chiama `impegna(hashImpegno)`. Il contratto salva l'hash e il blocco attuale in `impegni[msg.sender]`. Dall'hash non si risale alla parola.

2. **Rivelazione.** Almeno `ATTESA_MINIMA` blocchi (3) dopo quello dell'impegno, lo studente chiama `rivela(parola, sale)`. Il contratto controlla, in quest'ordine:
   - che `msg.sender` abbia un impegno (altrimenti `ImpegnoNonValido`);
   - che `block.number >= impegno.blocco + ATTESA_MINIMA` (altrimenti `RivelazioneTroppoPresto`);
   - che `keccak256(abi.encode(parola, sale, msg.sender))` sia uguale all'hash salvato (altrimenti `ImpegnoNonValido`);
   - che la parola sia giusta (altrimenti `RispostaSbagliata`);
   - che nessuno abbia già vinto (altrimenti `TagliaGiaVinta`).

**Perché l'indirizzo dentro l'impegno impedisce la copia.** Il bot può copiare tutto quello che vede:

- se copia l'**impegno** (lo stesso `hashImpegno`) e poi la **rivelazione** (stessa parola, stesso sale), il contratto ricalcola l'hash con `msg.sender` = indirizzo del bot. L'hash che esce è diverso da quello salvato, che contiene l'indirizzo dello studente: `ImpegnoNonValido`.
- per avere un impegno valido suo, il bot dovrebbe calcolare `keccak256(abi.encode(parola, sale, indirizzo del bot))`, ma per farlo gli serve la parola, che nell'impegno dello studente non si vede.

**Perché serve l'attesa minima.** Se si potesse impegnare e rivelare subito, il bot potrebbe vedere la `rivela` dello studente in attesa, leggerne la parola e mandare, con commissione più alta, una sua `impegna` più una sua `rivela`, prima dello studente. Con `block.number >= impegno.blocco + ATTESA_MINIMA`, invece, il bot che si impegna dopo aver visto la parola deve aspettare 3 blocchi prima di rivelare: nel frattempo la `rivela` dello studente viene eseguita e lo studente ha vinto. Con la sola regola "un blocco dopo" bastava che la `rivela` dello studente restasse in attesa per un blocco (per esempio per una commissione bassa) e il bot vinceva.

## Rischi residui

- **Chi rivela espone la parola.** Dopo la `rivela` la parola è pubblica. Se un altro aveva già un impegno valido con la stessa parola (l'aveva trovata anche lui, per esempio leggendo lo storage), può rivelare a sua volta e, con una commissione più alta, passare davanti. Commit-reveal protegge da chi copia, non da chi conosce già la risposta.
- **Sale debole.** Se il sale è indovinabile (per esempio 0 o una parola comune) e le parole possibili sono poche, il bot può provare tutte le combinazioni `(parola, sale, indirizzo dello studente)` finché trova l'hash dell'impegno, e così scoprire la parola prima della rivelazione. Il sale deve essere lungo e casuale.
- **Rivelazione bloccata troppo a lungo.** L'attesa minima protegge solo se la `rivela` dello studente entra in un blocco entro `ATTESA_MINIMA` blocchi da quando il bot l'ha vista. Se resta in attesa più a lungo (commissione troppo bassa, rete congestionata), il bot fa in tempo a impegnarsi, aspettare e rivelare prima di lui. Un test lo mostra. Un'attesa più lunga riduce il rischio ma non lo toglie, e rende il gioco più lento.
- **Due transazioni.** Impegno e rivelazione costano due transazioni e quindi due commissioni, e il giocatore deve aspettare `ATTESA_MINIMA` blocchi. Sul nodo locale la rete `node` produce un blocco ogni 2 secondi, quindi l'attesa dura circa 6 secondi anche se nessuno manda transazioni.
- **La Cassaforte resta leggibile.** TagliaSicura corregge il front-running, non la Cassaforte: la parola segreta si legge ancora dallo slot 0. In questa sfida è voluto (è la soluzione), ma in un caso reale il segreto andrebbe salvato solo come hash.

## Pattern e slide

- **Front-running ed esempio della taglia con commit-reveal** (L7, p. ~120–122): la taglia per chi trova la preimmagine di un hash è proprio lo schema di `TagliaIngenua` e `TagliaSicura`.
- **Commit-Reveal** (L7): `impegna` e `rivela` in `TagliaSicura`.
- **Trasparenza della catena** (L5): storage e transazioni in attesa sono pubblici; da qui sia `leggi-storage.ts` sia il front-running.
- **Pull over Push** (L7): `rispondi` e `rivela` non inviano ETH; il vincitore ritira il premio con `ritira()`.
- **Checks-Effects-Interactions** (L7): in `ritira` l'importo da ritirare si azzera prima dell'invio; in più `ritira` è `nonReentrant`.
- **Guard Check** (L7): i controlli iniziali di `rispondi`, `rivela` e `ritira`.
