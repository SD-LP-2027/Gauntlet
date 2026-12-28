# Architettura

Gauntlet è formato da tre parti: gli smart contract, un sito e un piccolo backend. Il sito parla con i contratti attraverso MetaMask e con il backend via HTTP. Il backend non tocca la blockchain: gestisce solo il login e il registro delle matricole.

```mermaid
flowchart LR
    FE["Frontend<br/>React + ethers"]
    MM["MetaMask<br/>chiavi e firme"]
    BE["Backend<br/>Express"]
    RE[("registro.json<br/>indirizzo, matricola")]
    subgraph catena["Sulla catena (rete Hardhat locale)"]
        GA["Gauntlet<br/>istanze e punti"]
        AT["Attestato<br/>ERC-721 bloccato"]
        FA["4 fabbriche<br/>ILivello"]
        IS["Istanze<br/>contratti vulnerabili"]
        TA["Cassaforte e taglie<br/>separate da Gauntlet"]
    end
    FE --> MM
    MM -->|transazioni| GA
    MM --> TA
    GA -->|conia| AT
    GA -->|crea, verifica| FA
    FA -->|crea| IS
    FE -->|login e matricola| BE
    BE --> RE
```

La matricola non arriva mai sulla catena: nessuna funzione dei contratti la accetta.

## Tecnologie

| Parte | Scelta | Motivo |
|---|---|---|
| Contratti | Solidity 0.8.28 | Versione fissata, supportata da Slither e OpenZeppelin |
| Ambiente | Hardhat 3.25.0, TypeScript | Rete locale con controllo sulla produzione dei blocchi, necessario per il bot |
| Libreria contratti | OpenZeppelin 5.6.1 | Ruoli, pausa, protezione dalla reentrancy, ERC-721 ed EIP-712 già verificati |
| Test | Mocha, Chai, ethers 6.18.0 | Stessa libreria in test, script, backend e frontend |
| Backend | Node.js 22, Express 5.3.0 | Poche rotte, nessun database |
| Frontend | React 19, Vite, Tailwind CSS | Interfaccia semplice da avviare |
| Analisi statica | Slither 0.11.6 | Lo strumento visto a lezione |

## I contratti

Firme, permessi, eventi ed errori di ogni funzione sono in [interfacce.md](interfacce.md). Qui c'è il ruolo di ogni contratto e il perché delle scelte.

### Gauntlet

È il cuore del sistema: tiene l'elenco dei livelli, ricorda a chi appartiene ogni istanza e assegna i punti. Usa i ruoli, la pausa e la protezione dalla reentrancy di OpenZeppelin.

- **Una consegna sbagliata non fa revert.** Un revert cancellerebbe anche l'evento. Così il tentativo resta registrato e lo studente può riprovare con la stessa istanza.
- **Non ci sono cicli.** Un ciclo su un elenco che cresce può superare il limite di gas e bloccare il contratto. La classifica si ricostruisce fuori dalla catena, leggendo gli eventi `ConsegnaRiuscita`.
- **I punti si assegnano una volta sola per livello.** Una seconda istanza risolta dello stesso livello vale 0 punti.

### Attestato

È un token ERC-721 che non si può trasferire. Tutti i trasferimenti passano dalla funzione interna `_update`: un solo controllo lì li blocca tutti. Anche le approvazioni fanno revert.

Solo chi ha il ruolo `CONIATORE` può coniare, e quel ruolo è di Gauntlet. L'ultima transazione del deploy è la rinuncia del docente al ruolo di amministratore di Attestato: da quel momento nessuno può più dare `CONIATORE` ad altri.

### Fabbriche e istanze

Ogni livello ha una fabbrica, che crea le istanze e sa dire se sono risolte. Tutte implementano la stessa interfaccia, `ILivello`, quindi Gauntlet non conosce i dettagli dei livelli.

| Livello | Quando `verifica` restituisce vero |
|---|---|
| Il Caveau | Saldo minore di 0.0001 ETH |
| La Lotteria | Saldo uguale a 0 |
| Il Buono firmato | Saldo minore dell'importo di un buono (0.0001 ETH) |
| Il Salvadanaio | Saldo non multiplo di una quota, oppure oltre l'obiettivo |

Caveau e Buono usano una soglia e non lo zero perché chiunque può forzare 1 wei in un'istanza altrui: con lo zero esatto, quel wei farebbe fallire anche la soluzione giusta.

**Per aggiungere un livello** si scrive una fabbrica che implementa `ILivello`, se ne fa il deploy e il docente la registra con `registraLivello`. Il contratto Gauntlet non cambia. Il sito lo elenca con un testo generico; per dargli titolo e descrizione vanno aggiunti i suoi dati in `scripts/deploy.ts`, `frontend/src/servizi/contratti.js` e `frontend/src/livelli/descrizioni.js`.

### Cassaforte e taglie

Sono separate da Gauntlet: non danno punti né attestati. `Cassaforte` custodisce la parola segreta, `TagliaIngenua` e `TagliaSicura` pagano 1 ETH a chi la trova. In entrambe il premio non parte da solo: il vincitore lo ritira con `ritira`. Così un vincitore che non può ricevere ETH non blocca il contratto.

## I flussi principali

### Login

L'accesso segue lo schema challenge-response: il server propone una sfida sempre diversa e l'utente la firma. Non esistono password e la chiave non lascia mai MetaMask.

```mermaid
sequenceDiagram
    participant U as Frontend e MetaMask
    participant S as Backend
    U->>S: chiedo una sfida per il mio indirizzo
    S->>U: messaggio con nonce casuale, valido 5 minuti
    Note over U: firma con MetaMask
    U->>S: indirizzo e firma
    Note over S: cancella il nonce, recupera<br/>l'indirizzo dalla firma e confronta
    S->>U: token di sessione, valido 1 ora
```

Il messaggio contiene indirizzo, sito, chain ID, nonce, data e scadenza, e dice che la firma non autorizza alcuna transazione. Si ispira allo standard [Sign-In with Ethereum](https://eips.ethereum.org/EIPS/eip-4361).

### Dalla creazione alla consegna

```mermaid
sequenceDiagram
    actor S as Studente
    participant G as Gauntlet
    participant F as Fabbrica
    participant I as Istanza
    participant A as Attestato
    S->>G: creaIstanza(id) con 0.001 ETH
    G->>F: creaIstanza(studente)
    F->>I: crea il contratto con gli ETH
    G-->>S: evento IstanzaCreata
    S->>I: attacco
    S->>G: consegna(istanza)
    G->>F: verifica(istanza, studente)
    alt risolta, prima volta
        G->>A: conia(studente, id)
        G-->>S: evento ConsegnaRiuscita, 100 punti
    else non risolta
        G-->>S: evento ConsegnaFallita, si può riprovare
    end
```

### Taglia sicura

1. Lo studente calcola nel browser l'hash di parola, sale casuale e proprio indirizzo, e lo invia con `impegna`.
2. Aspetta almeno 3 blocchi.
3. Invia parola e sale con `rivela`. Il contratto ricalcola l'hash con l'indirizzo di chi chiama.
4. Se vince, incassa con `ritira`.

Il perché di ogni passaggio è in [livelli/taglia.md](livelli/taglia.md).

## Backend

| Rotta | Accesso | Cosa fa |
|---|---|---|
| `GET /api/auth/sfida?indirizzo=0x…` | Libero | Restituisce il messaggio da firmare |
| `POST /api/auth/verifica` | Libero | Controlla la firma e rilascia il token |
| `POST /api/registro` | Con token | Salva o sostituisce la propria matricola (10 cifre) |
| `GET /api/registro/me` | Con token | Legge la propria matricola |
| `DELETE /api/registro/me` | Con token | Cancella la propria matricola |
| `GET /api/registro` | Solo docente | Elenco completo delle matricole |

Il token si invia nell'intestazione `Authorization: Bearer <token>`. L'indirizzo usato per salvare o cancellare arriva sempre dal token, mai dalla richiesta: uno studente non può toccare la riga di un altro.

La configurazione è in `backend/.env`:

| Variabile | Significato |
|---|---|
| `PORTA` | Porta del backend. Il sito si aspetta la 3001 |
| `ORIGINE_FRONTEND` | Unico sito ammesso dal CORS, scritto anche nel messaggio da firmare |
| `DOCENTE_ADDRESS` | L'unico indirizzo che può leggere l'elenco completo |

## Frontend

Il sito usa indirizzi e ABI generati da `npm run deploy:local`, in `frontend/src/contratti/`: quei file non si modificano a mano.

- Prima delle transazioni il sito le simula con `staticCall`. Se la simulazione fallisce, l'utente vede il nome dell'errore senza spendere gas.
- La voce Docente compare solo a chi ha il ruolo, ma è una comodità: la protezione vera è nei contratti e nel backend.
- Se in MetaMask cambia l'account la sessione si chiude, perché il token appartiene a un indirizzo preciso.

## Dove stanno i dati

| Dato | Dove | Perché |
|---|---|---|
| Istanze, punti, attestati, tentativi | Catena | Devono essere controllabili da tutti |
| Premi delle taglie | Catena | Sono depositati nel contratto, non promessi |
| Collegamento tra indirizzo e matricola | File `backend/data/registro.json` | È un dato personale e deve potersi cancellare |
| Nonce e sessioni | Memoria del backend | Durano poco e spariscono al riavvio |
| Token di sessione | `sessionStorage` del browser | Resta solo in quella scheda |
| Parola e sale della taglia | `localStorage` del browser | Servono per rivelare anche dopo aver chiuso la scheda |

Gli aspetti di privacy sono in [privacy.md](privacy.md).

## Deploy

`scripts/deploy-contratti.ts` contiene la funzione che pubblica tutto, usata da `npm run deploy:local`, dalla demo completa e dal test del flusso completo. L'ordine è fisso:

1. `Attestato`, poi `Gauntlet`, che riceve il ruolo `CONIATORE`.
2. Le quattro fabbriche e la loro registrazione, con id da 0 a 3.
3. `Cassaforte` e le due taglie, ognuna con 1 ETH.
4. La rinuncia del docente al ruolo di amministratore di Attestato.

L'indirizzo di un contratto dipende solo da chi lo pubblica e da quante transazioni ha già fatto. Su un nodo nuovo gli indirizzi sono quindi sempre gli stessi, uguali a quelli in `deployments/localhost.json`.

Il nodo avviato con `npm run node` produce un blocco a ogni transazione e, in più, uno ogni 2 secondi: così l'attesa di `TagliaSicura` scorre anche quando nessuno invia transazioni.

## Compromessi

| Scelta | Cosa si guadagna | Cosa si perde |
|---|---|---|
| Solo rete locale | Nessun rischio per fondi veri, blocchi controllabili | Ordine delle transazioni più semplice che su una rete vera |
| Registro in un file | Facile da avviare e da leggere | Due scritture insieme possono far perdere una riga |
| Sessioni in memoria | Niente da proteggere su disco | Al riavvio del backend si rifà il login |
| Classifica dagli eventi | Nessun ciclo nei contratti | Il sito deve rileggere gli eventi |
| Un solo ruolo docente | Contratto semplice | Il docente va considerato fidato |
