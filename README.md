<p align="center">
  <img src="frontend/public/logo.png" alt="Logo di Gauntlet" width="220">
</p>

# Gauntlet

**Gauntlet è una palestra on-chain per imparare ad attaccare e difendere gli smart contract.** Il docente pubblica sfide, cioè contratti volutamente vulnerabili. Ogni studente riceve una propria copia (istanza) da attaccare. Quando pensa di aver vinto, la consegna: lo smart contract Gauntlet chiede al livello se l'attacco è riuscito e, in caso positivo, assegna punti e un attestato non trasferibile (ERC-721 soulbound). Una taglia con un bot di front-running mostra dal vivo l'attacco e la difesa con commit-reveal.

Progetto per l'esame di Sicurezza dei Dati, Laurea Magistrale in Informatica, Università di Salerno. Autori: Lorenzo Lucio Ruocco e Pietro Coticella.

> **Solo in locale.** I livelli sono vulnerabili apposta e le chiavi degli account di prova sono pubbliche. Non pubblicare questi contratti su una rete vera e non usare questi account con ETH veri.

## Indice

- [Le sfide](#le-sfide)
- [Documentazione](#documentazione)
- [Requisiti](#requisiti)
- [Installazione](#installazione)
- [Avvio](#avvio)
- [MetaMask](#metamask)
- [Provare Gauntlet dal sito](#provare-gauntlet-dal-sito)
- [Demo da terminale](#demo-da-terminale)
- [Test](#test)
- [Analisi con Slither](#analisi-con-slither)
- [Se qualcosa non va](#se-qualcosa-non-va)
- [Struttura del repository](#struttura-del-repository)

## Le sfide

| Sfida | Vulnerabilità | Difesa mostrata | Scheda |
|---|---|---|---|
| 1. Il Caveau | Reentrancy | Checks-Effects-Interactions e `ReentrancyGuard` | [caveau.md](docs/livelli/caveau.md) |
| 2. La Lotteria | Casualità prevedibile | Hash di un blocco futuro | [lotteria.md](docs/livelli/lotteria.md) |
| 3. Il Buono firmato | Riuso della firma e firma malleabile | EIP-712, registro dei buoni usati, scadenza | [buono.md](docs/livelli/buono.md) |
| 4. Il Salvadanaio | ETH forzati con `selfdestruct` | Contabilità interna | [salvadanaio.md](docs/livelli/salvadanaio.md) |
| Taglia | Dato `private` leggibile e front-running | Commit-reveal con attesa minima | [taglia.md](docs/livelli/taglia.md) |

I quattro livelli danno 100 punti e un attestato ciascuno. La taglia è separata: chi la vince ritira 1 ETH di prova. Le schede contengono la soluzione.

## Documentazione

| Documento | Cosa spiega |
|---|---|
| [docs/progetto.md](docs/progetto.md) | L'idea, gli obiettivi, cosa fa ogni parte, i test e i termini usati |
| [docs/architettura.md](docs/architettura.md) | I componenti, come comunicano e perché sono fatti così |
| [docs/sicurezza.md](docs/sicurezza.md) | Avversari, attacchi, difese, report di Slither e limiti |
| [docs/privacy.md](docs/privacy.md) | Dati trattati, GDPR e valutazione d'impatto |
| [docs/interfacce.md](docs/interfacce.md) | Riferimento di ogni contratto: funzioni, permessi, eventi, errori |
| [docs/demo-taglia.md](docs/demo-taglia.md) | La demo del bot, passo per passo |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Come si lavora: issue, branch, pull request, revisione |

## Requisiti

- Node.js 22, dalla versione 22.12 in poi (`node -v` per controllare)
- Git
- Un browser con l'estensione [MetaMask](https://metamask.io), solo per usare il sito
- Slither, solo per rifare l'analisi statica ([istruzioni](#analisi-con-slither))

I comandi sono gli stessi su Windows, macOS e Linux, tranne dove è indicato.

## Installazione

Si fa una volta sola:

```
git clone https://github.com/SD-LP-2027/Gauntlet.git
cd Gauntlet
npm ci
npm --prefix backend ci
npm --prefix frontend ci
```

Poi si crea il file di configurazione del backend copiando l'esempio. I valori già scritti vanno bene così.

| Terminale | Comando |
|---|---|
| PowerShell, macOS, Linux | `cp backend/.env.example backend/.env` |
| Prompt dei comandi di Windows (cmd) | `copy backend\.env.example backend\.env` |

## Avvio

Servono quattro terminali aperti nella cartella del progetto. I comandi vanno lanciati **in quest'ordine**:

| Terminale | Comando | Cosa succede |
|---|---|---|
| 1 | `npm run node` | Avvia la blockchain locale e stampa gli account di prova. Resta aperto |
| 2 | `npm run deploy:local` | Pubblica i contratti, stampa gli indirizzi e termina |
| 3 | `npm --prefix backend start` | Avvia il backend su `http://localhost:3001`. Resta aperto |
| 4 | `npm --prefix frontend run dev` | Avvia il sito sulla porta 5173. Resta aperto |

Il sito si apre all'indirizzo **http://localhost:5173**. Vite stampa `http://127.0.0.1:5173`, ma va usato `localhost`: il backend accetta richieste solo da lì.

La blockchain locale vive in memoria. Se si chiude il terminale 1 si riparte da zero: bisogna riavviare il nodo e rifare il deploy.

## MetaMask

1. **Installa l'estensione** da [metamask.io](https://metamask.io) e crea un portafoglio solo per il progetto. Se ne hai già uno con soldi veri, usa un profilo separato del browser.
2. **Importa gli account di prova** con la loro chiave privata, stampata nel terminale 1:

   | Account | Ruolo | L'indirizzo finisce con |
   |---|---|---|
   | `Account #0` | Docente | `2266` |
   | `Account #1` | Studente | `79C8` |

3. **Apri il sito** e premi "Connetti MetaMask".
4. **Passa alla rete locale:** se MetaMask è su un'altra rete, il sito propone di passare a quella giusta e di aggiungerla. A mano, i dati sono:

   | Campo | Valore |
   |---|---|
   | Nome | `Hardhat locale` |
   | URL RPC | `http://127.0.0.1:8545` |
   | Chain ID | `31337` |
   | Simbolo | `ETH` |

5. **Premi "Accedi firmando"** e conferma. È una firma, non una transazione: non costa nulla.

MetaMask può avvisare che il nome della rete non corrisponde al chain ID, perché negli elenchi pubblici quel numero è di un'altra rete. In locale è normale.

## Provare Gauntlet dal sito

Con l'account dello studente:

1. Nella pagina **Sfide** crea un'istanza di un livello. Costa 0.001 ETH di prova, che diventano il contenuto del contratto da attaccare.
2. Attacca l'istanza. Uno studente scrive il proprio attacco; per una prova veloce c'è la soluzione di riferimento, che attacca tutte le istanze create dall'account n. 1:

   ```
   npx hardhat run scripts/laboratorio/attacca-istanze.ts --network localhost
   ```

3. Torna su **Sfide** e consegna l'istanza. Punti e attestato compaiono in **Profilo** e in **Classifica**.
4. Nella pagina **Taglia** si può giocare su `TagliaIngenua` e su `TagliaSicura`. La parola segreta si trova leggendo lo storage della Cassaforte, come spiega [la scheda](docs/livelli/taglia.md#perché-private-non-è-segreto).

Con l'account del docente compare anche la pagina **Docente**: livelli, pausa ed elenco delle matricole.

## Demo da terminale

La demo non usa il sito né MetaMask. Serve solo il nodo, meglio se appena avviato con `npm run node`:

| Comando | Cosa mostra | Durata |
|---|---|---|
| `npm run demo` | Deploy, attacco e consegna dei quattro livelli, poi la taglia con il bot | Circa un minuto |
| `npm run demo:taglia` | Solo la taglia: il bot vince su `TagliaIngenua` e perde su `TagliaSicura` | Circa 25 secondi |
| `npm run demo:taglia:piano-b` | Stesso risultato senza ascoltare le transazioni in attesa, se il bot non si collega | Pochi secondi |

La demo controlla ogni passaggio e si ferma con un errore se un attacco non riesce. `npm run demo` fa da sé il deploy: non serve `deploy:local`.

## Test

```
npx hardhat test
npm --prefix backend test
```

Sono 96 test sui contratti e 19 sul backend. Non serve il nodo acceso. Gli stessi comandi girano su GitHub Actions a ogni pull request verso `main`. L'elenco di ciò che coprono è in [docs/progetto.md](docs/progetto.md#test).

Per lanciare un solo file:

```
npx hardhat test test/core/gauntlet.test.ts
```

## Analisi con Slither

Gli output sono già in [docs/slither/](docs/slither/) e sono commentati in [docs/sicurezza.md](docs/sicurezza.md#report-di-slither). Per rifare l'analisi servono Python e pipx:

```
pipx install slither-analyzer==0.11.6
pipx install solc-select
solc-select install 0.8.28
solc-select use 0.8.28
npm run slither
```

Se dopo l'installazione il comando `slither` non si trova, lancia `pipx ensurepath` e riapri il terminale.

## Se qualcosa non va

| Problema | Cosa fare |
|---|---|
| "Backend non raggiungibile" | Controlla che il terminale 3 sia aperto e che l'indirizzo sia `http://localhost:5173` |
| Il backend dice "Configurazione mancante" | Manca `backend/.env`: vedi [Installazione](#installazione) |
| "Contratti non trovati sul nodo" | Il nodo è stato riavviato: rilancia `npm run deploy:local` e ricarica la pagina |
| Errore `HHE703` in una demo | Il nodo non è avviato: `npm run node` in un altro terminale |
| Demo interrotta con Ctrl+C | Il nodo può restare senza produrre blocchi da solo: riavvialo |
| "Nonce too high" o "could not coalesce error" dopo un riavvio del nodo | MetaMask ricorda le transazioni vecchie: vedi qui sotto |
| La porta 5173 è occupata | Chiudi l'altro programma: il sito non cambia porta da solo |

**Nonce di MetaMask.** Dopo un riavvio del nodo, in MetaMask apri Impostazioni → Avanzate e cancella i dati della scheda attività, per ogni account usato. Se non basta, porta avanti il nonce dell'account sul nodo. Per lo studente, dopo il deploy:

```
node -e "fetch('http://127.0.0.1:8545',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'hardhat_setNonce',params:['0x70997970C51812dc3A010C7d01b50e0d17dc79C8','0x64']})}).then(r=>r.text()).then(console.log)"
```

`0x64` è 100 in esadecimale: serve un numero almeno pari al nonce che MetaMask vuole usare, e più alto a ogni nuovo riavvio. Poi ricarica la pagina.

## Struttura del repository

| Cartella | Contenuto |
|---|---|
| `contracts/core` | `Gauntlet` e `Attestato` |
| `contracts/interfaces` | `ILivello`, l'interfaccia comune delle fabbriche |
| `contracts/livelli` | I quattro livelli **vulnerabili** e le loro fabbriche |
| `contracts/laboratorio` | Contratti attaccanti e versioni corrette |
| `contracts/taglia` | `Cassaforte`, `TagliaIngenua`, `TagliaSicura` |
| `contracts/test-helpers` | Livello e istanza finti, usati solo nei test |
| `scripts` | Deploy, bot, demo, Slither, soluzioni da terminale |
| `test` | Test dei contratti e del flusso completo |
| `backend` | Login con firma e registro delle matricole |
| `frontend` | Il sito |
| `deployments` | Indirizzi dell'ultimo deploy locale |
| `docs` | Documentazione e output di Slither |

Le vulnerabilità stanno solo in `contracts/livelli` e, nella taglia, in `Cassaforte` e `TagliaIngenua`. Ognuna è segnata nel codice con `VULNERABILITÀ INTENZIONALE`.
