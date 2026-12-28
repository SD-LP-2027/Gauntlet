# Interfacce, eventi ed errori di Gauntlet

Le firme di questo file sono vincolanti. Ogni modifica a un'interfaccia passa da una PR che aggiorna anche questo file.

Regole comuni a tutti i contratti: nomi in italiano, errori personalizzati (`error Nome();`), un evento per ogni cambio di stato, NatSpec in italiano su ogni funzione pubblica. Importi: `COSTO_ISTANZA = 0.001 ether` per tutti i livelli, `PUNTI = 100` per livello. Versione del compilatore: `pragma solidity 0.8.28;`.

Nella colonna "Chi può chiamarla", "chiunque" vuol dire qualsiasi account o contratto.

## Indice

1. [Gauntlet](#1-gauntlet-issue3)
2. [Attestato](#2-attestato-issue2)
3. [Fabbriche dei livelli: ILivello e regole comuni](#3-fabbriche-dei-livelli-ilivello-e-regole-comuni-issue1)
4. [Livello 1 – Il Caveau](#4-livello-1--il-caveau-issue4)
5. [Livello 2 – La Lotteria](#5-livello-2--la-lotteria-issue5)
6. [Livello 3 – Il Buono firmato](#6-livello-3--il-buono-firmato-issue6)
7. [Livello 4 – Il Salvadanaio](#7-livello-4--il-salvadanaio-issue7)
8. [Cassaforte, TagliaIngenua e TagliaSicura](#8-cassaforte-tagliaingenua-e-tagliasicura-issue8)
9. [LivelloFinto e IstanzaFinta](#9-livellofinto-e-istanzafinta-issue1)
10. [Formato di indirizzi.json](#10-formato-di-indirizzijson)
11. [Account Hardhat usati](#11-account-hardhat-usati-convenzione)
12. [Limiti noti](#12-limiti-noti)

---

## 1. Gauntlet (Issue3)

`contract Gauntlet is AccessControl, Pausable, ReentrancyGuard` (OpenZeppelin). Eredita anche le funzioni pubbliche di `AccessControl` e `Pausable`.

```solidity
bytes32 public constant DOCENTE = keccak256("DOCENTE");

struct Livello  { ILivello fabbrica; bool attivo; }
struct Istanza  { address studente; uint256 idLivello; bool consegnata; }

Attestato public immutable attestato;
Livello[] public livelli;                                  // id = indice
mapping(address istanza => Istanza) public istanze;
mapping(address studente => mapping(uint256 idLivello => bool)) public risolto;
mapping(address studente => uint256) public punteggio;
```

### Funzioni

| Firma | Chi può chiamarla | Cosa fa |
|---|---|---|
| `constructor(Attestato attestato_)` | chi fa il deploy | Salva l'Attestato; dà `DEFAULT_ADMIN_ROLE` e `DOCENTE` a `msg.sender`. |
| `registraLivello(ILivello fabbrica) external returns (uint256 idLivello)` | solo `DOCENTE` (`onlyRole`) | Aggiunge una fabbrica a `livelli`; l'id è l'indice. Il livello parte già attivo. |
| `impostaAttivo(uint256 idLivello, bool attivo) external` | solo `DOCENTE` (`onlyRole`) | Attiva o disattiva un livello; `LivelloInesistente` se l'id non esiste. |
| `creaIstanza(uint256 idLivello) external payable returns (address)` | chiunque, se non in pausa (`whenNotPaused`, `nonReentrant`) | Crea un'istanza del livello per `msg.sender` tramite la fabbrica. |
| `consegna(address istanza) external returns (bool risolta)` | chiunque, se non in pausa (`whenNotPaused`, `nonReentrant`); deve essere lo studente dell'istanza | Chiede alla fabbrica se l'istanza è risolta; se sì assegna punti e attestato. |
| `pausa() external` | solo `DOCENTE` (`onlyRole`) | Mette in pausa `creaIstanza` e `consegna`. |
| `riprendi() external` | solo `DOCENTE` (`onlyRole`) | Toglie la pausa. |
| `numeroLivelli() external view returns (uint256)` | chiunque | Numero di livelli registrati. |
| `DOCENTE() view returns (bytes32)` | chiunque | Identificatore del ruolo docente. |
| `attestato() view returns (Attestato)` | chiunque | Indirizzo del contratto Attestato. |
| `livelli(uint256) view returns (ILivello fabbrica, bool attivo)` | chiunque | Dati del livello con quell'id. |
| `istanze(address) view returns (address studente, uint256 idLivello, bool consegnata)` | chiunque | Dati di un'istanza. |
| `risolto(address studente, uint256 idLivello) view returns (bool)` | chiunque | true se lo studente ha già risolto il livello. |
| `punteggio(address studente) view returns (uint256)` | chiunque | Punti totali dello studente. |

### Eventi

```solidity
event LivelloRegistrato(uint256 indexed idLivello, address fabbrica, string nome);
event LivelloAttivato(uint256 indexed idLivello, bool attivo);
event IstanzaCreata(address indexed studente, uint256 indexed idLivello, address istanza);
event ConsegnaRiuscita(address indexed studente, uint256 indexed idLivello, address istanza, uint256 punti);
event ConsegnaFallita(address indexed studente, uint256 indexed idLivello, address istanza);
```

### Errori

```solidity
error LivelloInesistente();
error LivelloNonAttivo();
error IstanzaSconosciuta();
error IstanzaNonTua();
error IstanzaGiaConsegnata();
```

### Logica di `consegna` (ordine obbligatorio)

1. *Guard Check:* `Istanza storage i = istanze[istanza];` se `i.studente == address(0)` → `IstanzaSconosciuta`; se `i.studente != msg.sender` → `IstanzaNonTua`; se `i.consegnata` → `IstanzaGiaConsegnata`.
2. Chiamata view: `bool ok = livelli[i.idLivello].fabbrica.verifica(istanza, msg.sender);`
3. Se `!ok`: emette `ConsegnaFallita` e restituisce `false` (nessun revert, così il tentativo resta registrato).
4. *Effects:* `i.consegnata = true;` se `!risolto[msg.sender][id]`: `risolto = true`, `punteggio += punti`, `primaVolta = true`.
5. *Interactions:* solo se `primaVolta`, `attestato.conia(msg.sender, id)`. Emette `ConsegnaRiuscita` (punti = 0 se non è la prima volta). Restituisce `true`.

**Pattern da citare nei commenti:** Access Restriction (`onlyRole`), Guard Check (punto 1), Checks-Effects-Interactions (punti 4–5), Emergency Stop (`pausa`), State Machine leggera (istanza consegnata / non consegnata), Factory Creation (le fabbriche). **Vietato:** cicli `for`/`while` in Gauntlet.

---

## 2. Attestato (Issue2)

`contract Attestato is ERC721, AccessControl` (OpenZeppelin): attestato non trasferibile (soulbound). Eredita anche le funzioni pubbliche di `ERC721` e `AccessControl`.

```solidity
bytes32 public constant CONIATORE = keccak256("CONIATORE");
uint256 private prossimoId = 1;                         // 0 = "nessun attestato"
mapping(uint256 tokenId => uint256) public livelloDi;
mapping(address studente => mapping(uint256 idLivello => uint256 tokenId)) public attestatoDi;
```

### Funzioni

| Firma | Chi può chiamarla | Cosa fa |
|---|---|---|
| `constructor()` | chi fa il deploy | `ERC721("Attestato Gauntlet", "GAUNTLET")`; dà `DEFAULT_ADMIN_ROLE` a `msg.sender`, che poi assegna `CONIATORE` a Gauntlet. Non assegna `CONIATORE` a nessuno. Come ultima transazione del deploy il docente rinuncia a `DEFAULT_ADMIN_ROLE` (`renounceRole`): da lì nessuno può più dare o togliere `CONIATORE`. |
| `conia(address studente, uint256 idLivello) external returns (uint256 tokenId)` | solo `CONIATORE` (`onlyRole`): è Gauntlet a chiamarla in `consegna` | Conia l'attestato dello studente per quel livello. |
| `locked(uint256 tokenId) external view returns (bool)` | chiunque | Sempre `true` se il token esiste (ERC-5192 minimale). |
| `CONIATORE() view returns (bytes32)` | chiunque | Identificatore del ruolo che può coniare. |
| `livelloDi(uint256 tokenId) view returns (uint256)` | chiunque | Livello a cui si riferisce l'attestato. |
| `attestatoDi(address studente, uint256 idLivello) view returns (uint256 tokenId)` | chiunque | Attestato dello studente per quel livello (0 = nessuno). |

**Override:** `_update` (revert se `from != 0` e `to != 0`, cioè niente trasferimenti), `approve`, `setApprovalForAll`, `supportsInterface`.

Usare `_mint`, **non** `_safeMint`: `_safeMint` chiama `onERC721Received` sul destinatario, che potrebbe essere il contratto dello studente, e aprirebbe una reentrancy dentro `consegna`.

### Eventi

```solidity
event Locked(uint256 tokenId);                          // ERC-5192 minimale
```

### Errori

```solidity
error NonTrasferibile();
error AttestatoGiaPresente();
```

---

## 3. Fabbriche dei livelli: ILivello e regole comuni (Issue1)

File: `contracts/interfaces/ILivello.sol`. Pattern **Factory Creation** (L7, p. ~270).

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice Interfaccia che ogni fabbrica di livello implementa. Solo Gauntlet la chiama.
interface ILivello {
    /// @notice Crea un'istanza del livello per `studente`. msg.value = COSTO_ISTANZA.
    /// @dev Deve revertire con SoloGauntlet() se msg.sender non è Gauntlet
    ///      e con ImportoErrato() se msg.value != COSTO_ISTANZA.
    function creaIstanza(address studente) external payable returns (address istanza);

    /// @notice true se `istanza` risulta risolta. È view: non cambia stato.
    function verifica(address istanza, address studente) external view returns (bool);

    function nome() external view returns (string memory);
    function punti() external view returns (uint256);
}
```

(Nel file `.sol`, `nome()` e `punti()` hanno anche un `@notice`; le firme sono queste.)

**Ogni fabbrica ha:** `address public immutable gauntlet;` impostato nel costruttore, `uint256 public constant COSTO_ISTANZA = 0.001 ether;`, il modificatore `soloGauntlet`, gli errori `SoloGauntlet()` e `ImportoErrato()`, l'evento `IstanzaGenerata(address indexed studente, address istanza)`.

### Funzioni

| Firma | Chi può chiamarla | Cosa fa |
|---|---|---|
| `creaIstanza(address studente) external payable returns (address istanza)` | solo Gauntlet (`soloGauntlet`), con `msg.value == COSTO_ISTANZA` | Crea un'istanza del livello per `studente`. |
| `verifica(address istanza, address studente) external view returns (bool)` | chiunque | true se l'istanza risulta risolta; non cambia stato. |
| `nome() external view returns (string memory)` | chiunque | Nome del livello. |
| `punti() external view returns (uint256)` | chiunque | Punti del livello (100). |
| `gauntlet() view returns (address)` | chiunque | Indirizzo di Gauntlet. |
| `COSTO_ISTANZA() view returns (uint256)` | chiunque | 0.001 ether. |

### Eventi

```solidity
event IstanzaGenerata(address indexed studente, address istanza);
```

### Errori

```solidity
error SoloGauntlet();
error ImportoErrato();
```

---

## 4. Livello 1 – Il Caveau (Issue4)

### Caveau (istanza, vulnerabile)

| Firma | Chi può chiamarla | Cosa fa |
|---|---|---|
| `deposita() external payable` | chiunque | Aggiunge `msg.value` a `saldi[msg.sender]`. |
| `preleva() external` | chiunque abbia un saldo | Invia tutto il saldo a `msg.sender`. **VULNERABILITÀ INTENZIONALE: reentrancy** (interazione prima dell'effetto). |
| `saldi(address) view returns (uint256)` | chiunque | Saldo depositato da un indirizzo. |

```solidity
// VULNERABILITÀ INTENZIONALE: reentrancy
function preleva() external {
    uint256 importo = saldi[msg.sender];
    require(importo > 0, "Niente da prelevare");
    (bool ok, ) = msg.sender.call{value: importo}("");   // interazione PRIMA dell'effetto
    require(ok, "Invio fallito");
    saldi[msg.sender] = 0;
    emit Prelievo(msg.sender, importo);
}
```

**Eventi:**

```solidity
event Deposito(address indexed chi, uint256 importo);
event Prelievo(address indexed chi, uint256 importo);
```

**Errori:** nessun errore personalizzato; messaggi di `require`: `"Niente da prelevare"`, `"Invio fallito"`.

### Fabbrica del Caveau

Regole comuni della sezione 3. `creaIstanza` crea il Caveau e chiama `deposita{value: msg.value}()`; `verifica` = `istanza.balance < SOGLIA_SVUOTATO`, con `uint256 public constant SOGLIA_SVUOTATO = 0.0001 ether` (quanto deposita il ladro); nome "Il Caveau". La soglia serve perché chiunque può forzare qualche wei nell'istanza con `selfdestruct` e il ladro preleva solo a passi di 0.0001 ether: con `== 0` la soluzione fallirebbe.

### Soluzione: LadroCaveau

| Firma | Chi può chiamarla | Cosa fa |
|---|---|---|
| `constructor(Caveau caveau_)` | chi fa il deploy | Salva il Caveau da attaccare. |
| `attacca() payable` | lo studente | Deposita 0.0001 ether e chiama `preleva`. |
| `receive()` | il Caveau (quando invia ETH) | Richiama `preleva` finché `address(caveau).balance >= 0.0001 ether`. |
| `DEPOSITO() view returns (uint256)` | chiunque | 0.0001 ether. |
| `caveau() view returns (Caveau)` | chiunque | Indirizzo del Caveau da attaccare. |

Il bottino resta nel contratto: non c'è una funzione per ritirarlo.

**Errori:**

```solidity
error ImportoErrato();                                  // in attacca, se msg.value != DEPOSITO
```

### Correzione: CaveauCorretto

`contract CaveauCorretto is ReentrancyGuard`. Azzera il saldo prima dell'invio + `nonReentrant`.

| Firma | Chi può chiamarla | Cosa fa |
|---|---|---|
| `deposita() external payable` | chiunque | Aggiunge `msg.value` a `saldi[msg.sender]`. |
| `preleva() external` | chiunque abbia un saldo (`nonReentrant`) | Azzera il saldo di `msg.sender`, poi glielo invia. |
| `saldi(address) view returns (uint256)` | chiunque | Saldo depositato da un indirizzo. |

**Eventi:** gli stessi del Caveau, `Deposito` e `Prelievo`.

**Errori:**

```solidity
error NienteDaPrelevare();
error InvioFallito();
```

---

## 5. Livello 2 – La Lotteria (Issue5)

### Lotteria (istanza, vulnerabile)

| Firma | Chi può chiamarla | Cosa fa |
|---|---|---|
| `constructor() payable` | chi fa il deploy (la fabbrica) | `msg.value` è il montepremi. |
| `gioca(uint256 numero) external payable` | chiunque, con `msg.value == PUNTATA` | Estrae un numero da 0 a 99; se è uguale a `numero`, invia tutto il saldo a `msg.sender`. **VULNERABILITÀ INTENZIONALE: casualità prevedibile**. |
| `PUNTATA() view returns (uint256)` | chiunque | 0.0001 ether. |

```solidity
// VULNERABILITÀ INTENZIONALE: casualità prevedibile
function gioca(uint256 numero) external payable {
    require(msg.value == PUNTATA, "Puntata errata");
    uint256 estratto = uint256(keccak256(abi.encodePacked(
        blockhash(block.number - 1), block.timestamp, msg.sender))) % 100;
    emit Giocata(msg.sender, numero, estratto);
    if (numero == estratto) {
        (bool ok, ) = msg.sender.call{value: address(this).balance}("");
        require(ok, "Invio fallito");
    }
}
```

**Eventi:**

```solidity
event Giocata(address indexed chi, uint256 numero, uint256 estratto);
```

**Errori:** nessun errore personalizzato; messaggi di `require`: `"Puntata errata"`, `"Invio fallito"`.

### Fabbrica della Lotteria

Regole comuni della sezione 3. `creaIstanza` esegue `new Lotteria{value: msg.value}()`; `verifica` = saldo dell'istanza uguale a 0; nome "La Lotteria".

### Soluzione: LadroLotteria

Calcola lo stesso `estratto` usando `address(this)` e chiama `gioca` nella stessa transazione; ha `receive()` per ricevere il premio.

| Firma | Chi può chiamarla | Cosa fa |
|---|---|---|
| `attacca(Lotteria lotteria) external payable` | lo studente, con `msg.value == PUNTATA` | Calcola `estratto` con la formula della Lotteria e `address(this)` al posto di `msg.sender`, poi chiama `lotteria.gioca{value: msg.value}(estratto)` nella stessa transazione. |
| `receive() external payable` | la Lotteria (quando invia il premio) | Riceve il premio, che resta nel contratto (nessuna funzione di prelievo). |

### Correzione: LotteriaCorretta

```solidity
uint256 public constant PUNTATA = 0.0001 ether;

struct Scommessa { uint256 numero; uint256 blocco; }      // blocco = 0: nessuna giocata

mapping(address giocatore => Scommessa) public giocate;
```

(La struct si chiama `Scommessa` e non `Giocata` perché in Solidity non può avere lo stesso nome dell'evento `Giocata` dello stesso contratto.)

| Firma | Chi può chiamarla | Cosa fa |
|---|---|---|
| `constructor() payable` | chi fa il deploy | `msg.value` è il montepremi. |
| `gioca(uint256 numero) external payable` | chiunque, con `msg.value == PUNTATA` (altrimenti `PuntataErrata`) | Salva `giocate[msg.sender] = Scommessa(numero, block.number)` ed emette `Giocata`. |
| `riscuoti() external` | chi ha una giocata salvata (altrimenti `NessunaGiocata`) | Richiede `block.number >= blocco + 2` e `block.number <= blocco + 256` (altrimenti `GiocataScaduta`); estrae `uint256(keccak256(abi.encodePacked(blockhash(blocco + 1), msg.sender))) % 100`; cancella la giocata prima di pagare; emette `Estrazione`; se l'estratto è uguale al numero invia tutto il saldo a `msg.sender` (se l'invio non riesce, `InvioFallito`). |
| `PUNTATA() view returns (uint256)` | chiunque | 0.0001 ether. |
| `giocate(address) view returns (uint256 numero, uint256 blocco)` | chiunque | Giocata in attesa di un giocatore. |

**Eventi:**

```solidity
event Giocata(address indexed chi, uint256 numero, uint256 blocco);
event Estrazione(address indexed chi, uint256 numero, uint256 estratto);
```

**Errori:**

```solidity
error GiocataScaduta();
error PuntataErrata();
error NessunaGiocata();
error InvioFallito();
```

---

## 6. Livello 3 – Il Buono firmato (Issue6)

### BuonoFirmato (istanza, vulnerabile)

| Firma | Chi può chiamarla | Cosa fa |
|---|---|---|
| `constructor(address firmatario_) payable` | chi fa il deploy (la fabbrica) | Salva il firmatario; `msg.value` è il fondo dei buoni. |
| `riscatta(address destinatario, uint256 importo, bytes calldata firma) external` | chiunque abbia una firma valida del firmatario | Paga `importo` a `destinatario`. **VULNERABILITÀ INTENZIONALE: riuso della firma** (niente nonce, niente indirizzo del contratto, niente chainId, niente registro delle firme usate) + `ecrecover` senza controllo di `s`. |
| `firmatario() view returns (address)` | chiunque | Indirizzo che firma i buoni. |

**Messaggio firmato:** `h = keccak256(abi.encodePacked(destinatario, importo))`, poi `keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", h))`, `ecrecover` con `r`, `s`, `v` estratti dai 65 byte; deve dare `firmatario` e non `address(0)`.

**Firma lato script (deploy):**

```ts
await docente.signMessage(ethers.getBytes(ethers.solidityPackedKeccak256(["address","uint256"], [destinatario, importo])))
```

**Eventi:**

```solidity
event BuonoRiscattato(address indexed destinatario, uint256 importo, bytes firma);
```

**Errori:** nessun errore personalizzato; messaggi di `require`: `"Firma non valida"`, `"Invio fallito"`.

### Fabbrica del Buono

Regole comuni della sezione 3. Costruttore `(gauntlet, firmatario, destinatario, importo, firma)`. `creaIstanza` crea `BuonoFirmato{value: 0.001 ether}(firmatario)` e chiama `riscatta(destinatario, importo, firma)` una volta, con l'`importo` passato al costruttore, che il deploy imposta a 0.0001 ether; `verifica` = saldo dell'istanza minore di `importo` (resta meno di un buono); nome "Il Buono firmato". Non si usa `== 0` perché chiunque può forzare qualche wei nell'istanza con `selfdestruct` e il riuso della firma preleva solo a passi di `importo`.

| Firma | Chi può chiamarla | Cosa fa |
|---|---|---|
| `firmatario() view returns (address)` | chiunque | Indirizzo che ha firmato il buono. |
| `destinatario() view returns (address)` | chiunque | Chi riceve gli ETH del buono. |
| `importo() view returns (uint256)` | chiunque | Importo del buono in wei. |

### Soluzione: scripts/laboratorio/riusa-firma.ts

Esporta `riusaFirma(ethers, indirizzo)`: legge l'evento `BuonoRiscattato` e, con l'account n. 1, richiama `riscatta` con la stessa firma finché il saldo dell'istanza non basta più (9 volte). Restituisce il numero di riusi.

### Correzione: BuonoCorretto

`contract BuonoCorretto is EIP712`.

- `EIP712("Gauntlet Buoni", "1")`.
- `struct Buono { address destinatario; uint256 importo; uint256 nonce; uint256 scadenza; }`
- `ECDSA.recover(_hashTypedDataV4(...), firma)`.
- `mapping(bytes32 => bool) usati`.

| Firma | Chi può chiamarla | Cosa fa |
|---|---|---|
| `constructor(address firmatario_) payable` | chi fa il deploy | Salva il firmatario; `msg.value` è il fondo dei buoni. |
| `riscatta(Buono calldata buono, bytes calldata firma) external` | chiunque abbia un buono firmato dal firmatario | Controlla scadenza, firma e riuso, segna il digest come usato e paga `importo` a `destinatario`. |
| `TIPO_BUONO() view returns (bytes32)` | chiunque | Hash EIP-712 del tipo `Buono`. |
| `firmatario() view returns (address)` | chiunque | Indirizzo che firma i buoni. |
| `usati(bytes32 digest) view returns (bool)` | chiunque | true se il buono con quel digest è già stato riscattato. |

**Eventi:**

```solidity
event BuonoRiscattato(address indexed destinatario, uint256 importo, bytes firma);
```

**Errori:**

```solidity
error BuonoGiaUsato();
error BuonoScaduto();
error FirmaNonValida();
error InvioFallito();
```

La firma malleabile (`s` alto) viene respinta prima, da `ECDSA` di OpenZeppelin, con `ECDSAInvalidSignatureS(bytes32 s)`.

---

## 7. Livello 4 – Il Salvadanaio (Issue7)

### Salvadanaio (istanza, vulnerabile)

| Firma | Chi può chiamarla | Cosa fa |
|---|---|---|
| `constructor(address beneficiario_) payable` | chi fa il deploy (la fabbrica) | Salva il beneficiario; `msg.value` è il saldo iniziale. |
| `versa() external payable` | chiunque, con `msg.value == QUOTA` | Versa una quota; revert se il saldo supera `OBIETTIVO`. |
| `rompi() external` | chiunque | Se il saldo è esattamente `OBIETTIVO`, invia tutto al beneficiario. **VULNERABILITÀ INTENZIONALE: logica basata su `address(this).balance` con uguaglianza stretta**. |
| `QUOTA() view returns (uint256)` | chiunque | 0.0001 ether. |
| `OBIETTIVO() view returns (uint256)` | chiunque | 0.002 ether. |
| `beneficiario() view returns (address)` | chiunque | Chi riceve il contenuto quando il salvadanaio si rompe. |

```solidity
function versa() external payable {
    require(msg.value == QUOTA, "Quota errata");
    require(address(this).balance <= OBIETTIVO, "Salvadanaio pieno");
}
// VULNERABILITÀ INTENZIONALE: logica basata su address(this).balance con uguaglianza stretta
function rompi() external {
    require(address(this).balance == OBIETTIVO, "Obiettivo non raggiunto");
    (bool ok, ) = beneficiario.call{value: address(this).balance}("");
    require(ok, "Invio fallito");
}
```

**Eventi:** nessun evento indicato.

**Errori:** nessun errore personalizzato; messaggi di `require`: `"Quota errata"`, `"Salvadanaio pieno"`, `"Obiettivo non raggiunto"`, `"Invio fallito"`.

### Fabbrica del Salvadanaio

Regole comuni della sezione 3. `creaIstanza` esegue `new Salvadanaio{value: msg.value}(studente)`; `verifica` = `bal % QUOTA != 0 || bal > OBIETTIVO` (con le sole funzioni del contratto il salvadanaio non potrà mai essere rotto); nome "Il Salvadanaio".

Il blocco è irreversibile se il saldo supera `OBIETTIVO`, perché nessuna funzione può farlo scendere. Se è ancora sotto l'obiettivo, `versa` non può ripararlo, ma qualcuno potrebbe forzare altri ETH fino a riportarlo a un multiplo esatto di `QUOTA` (dopo 1 wei ne bastano `QUOTA - 1`).

### Soluzione: Forzatore

`constructor(address payable bersaglio) payable { selfdestruct(bersaglio); }` con 1 wei.

### Correzione: SalvadanaioCorretto

`uint256 public totaleVersato`; `versa` aggiorna `totaleVersato`; `rompi` richiede `totaleVersato >= OBIETTIVO`; eventuale eccedenza recuperabile.

| Firma | Chi può chiamarla | Cosa fa |
|---|---|---|
| `constructor(address beneficiario_) payable` | chi fa il deploy | Salva il beneficiario; `totaleVersato = msg.value`. |
| `versa() external payable` | chiunque, con `msg.value == QUOTA` (altrimenti `QuotaErrata`) | Se `totaleVersato >= OBIETTIVO`, `SalvadanaioPieno`; altrimenti aggiorna `totaleVersato` ed emette `Versamento`. |
| `rompi() external` | chiunque | Se `totaleVersato < OBIETTIVO`, `ObiettivoNonRaggiunto`; altrimenti azzera `totaleVersato`, emette `Rottura` e invia al beneficiario solo l'importo contabilizzato (se l'invio non riesce, `InvioFallito`). |
| `recuperaEccedenza() external` | solo il beneficiario (altrimenti `SoloBeneficiario`) | Calcola `address(this).balance - totaleVersato`; se è 0, `NessunaEccedenza`; altrimenti emette `EccedenzaRecuperata` e la invia (se l'invio non riesce, `InvioFallito`). |
| `QUOTA() view returns (uint256)` | chiunque | 0.0001 ether. |
| `OBIETTIVO() view returns (uint256)` | chiunque | 0.002 ether. |
| `beneficiario() view returns (address)` | chiunque | Chi riceve il contenuto e l'eventuale eccedenza. |
| `totaleVersato() view returns (uint256)` | chiunque | ETH contabilizzati; gli ETH forzati non lo cambiano. |

**Eventi:**

```solidity
event Versamento(address indexed chi, uint256 importo);
event Rottura(address indexed beneficiario, uint256 importo);
event EccedenzaRecuperata(address indexed beneficiario, uint256 importo);
```

**Errori:**

```solidity
error QuotaErrata();
error SalvadanaioPieno();
error ObiettivoNonRaggiunto();
error SoloBeneficiario();
error NessunaEccedenza();
error InvioFallito();
```

---

## 8. Cassaforte, TagliaIngenua e TagliaSicura (Issue8)

### Cassaforte

| Firma | Chi può chiamarla | Cosa fa |
|---|---|---|
| `constructor(bytes32 parola)` | chi fa il deploy | Salva la parola segreta in `parolaSegreta` (`private`, slot 0: leggibile con `eth_getStorageAt`). |
| `eGiusta(bytes32 parola) external view returns (bool)` | chiunque | true se `parola` è la parola segreta. |

**Eventi:** nessuno. **Errori:** nessuno.

### TagliaIngenua (vulnerabile)

`contract TagliaIngenua is ReentrancyGuard`.

| Firma | Chi può chiamarla | Cosa fa |
|---|---|---|
| `constructor(Cassaforte c) payable` | chi fa il deploy | Collega la Cassaforte; `msg.value` è il premio. |
| `rispondi(bytes32 parola) external` | chiunque | Se la parola è giusta e la taglia non è già vinta, `msg.sender` diventa vincitore. **VULNERABILITÀ INTENZIONALE: front-running**. |
| `ritira() external` | chiunque abbia qualcosa da ritirare (`nonReentrant`) | Invia a `msg.sender` il suo `daRitirare`; fa revert con `InvioFallito` se l'invio non riesce. |
| `cassaforte() view returns (Cassaforte)` | chiunque | Indirizzo della Cassaforte. |
| `vincitore() view returns (address)` | chiunque | Vincitore della taglia (0 se nessuno). |
| `daRitirare(address) view returns (uint256)` | chiunque | Importo che un indirizzo può ritirare. |

**Eventi:**

```solidity
event TagliaVinta(address indexed vincitore, uint256 premio);
```

**Errori:**

```solidity
error TagliaGiaVinta();
error RispostaSbagliata();
error NienteDaRitirare();
error InvioFallito();
```

### TagliaSicura (commit-reveal)

`contract TagliaSicura is ReentrancyGuard`.

```solidity
struct Impegno { bytes32 hash; uint256 blocco; }
```

| Firma | Chi può chiamarla | Cosa fa |
|---|---|---|
| `constructor(Cassaforte c) payable` | chi fa il deploy | Collega la Cassaforte; `msg.value` è il premio. |
| `ATTESA_MINIMA() view returns (uint256)` | chiunque | Costante: 3 blocchi da aspettare tra impegno e rivelazione. |
| `impegna(bytes32 hashImpegno) external` | chiunque | Registra l'impegno di `msg.sender` con il blocco attuale; sovrascrive un impegno precedente. |
| `rivela(bytes32 parola, bytes32 sale) external` | chi ha un impegno (vedi regole sotto) | Controlla l'impegno e la parola; se tutto torna, `msg.sender` vince. |
| `ritira() external` | chiunque abbia qualcosa da ritirare (`nonReentrant`) | Invia a `msg.sender` il suo `daRitirare`; fa revert con `InvioFallito` se l'invio non riesce. |
| `cassaforte() view returns (Cassaforte)` | chiunque | Indirizzo della Cassaforte. |
| `vincitore() view returns (address)` | chiunque | Vincitore della taglia (0 se nessuno). |
| `impegni(address) view returns (bytes32 hash, uint256 blocco)` | chiunque | Impegno registrato da un indirizzo. |
| `daRitirare(address) view returns (uint256)` | chiunque | Importo che un indirizzo può ritirare. |

**Regole di `rivela`:**

- l'impegno di `msg.sender` esiste;
- `block.number >= impegno.blocco + ATTESA_MINIMA` (altrimenti `RivelazioneTroppoPresto`);
- `keccak256(abi.encode(parola, sale, msg.sender)) == impegno.hash` (altrimenti `ImpegnoNonValido`);
- la parola è giusta;
- la taglia non è già vinta.

L'indirizzo dentro l'impegno impedisce a chiunque di riusare l'impegno o la rivelazione di un altro; l'attesa minima obbliga chi si impegna dopo aver visto la risposta altrui ad aspettare `ATTESA_MINIMA` blocchi, e nel frattempo la rivelazione vera viene inclusa. Se la rivelazione vera resta in attesa per tutti quei blocchi, chi copia può ancora vincere (vedi docs/livelli/taglia.md).

**Eventi:**

```solidity
event ImpegnoRegistrato(address indexed chi, uint256 blocco);
event TagliaVinta(address indexed vincitore, uint256 premio);
```

**Errori:**

```solidity
error TagliaGiaVinta();
error ImpegnoNonValido();
error RivelazioneTroppoPresto();
error RispostaSbagliata();
error NienteDaRitirare();
error InvioFallito();
```

---

## 9. LivelloFinto e IstanzaFinta (Issue1)

Contratti in `contracts/test-helpers/`. Servono solo nei test di Gauntlet.

### IstanzaFinta

| Firma | Chi può chiamarla | Cosa fa |
|---|---|---|
| `imposta(bool r) external` | chiunque (serve solo nei test) | Imposta `risolta = r`. |
| `risolta() view returns (bool)` | chiunque | true se l'istanza è da considerare risolta. |

**Eventi:** nessuno. **Errori:** nessuno.

### LivelloFinto

`contract LivelloFinto is ILivello`, con le regole comuni delle fabbriche (sezione 3).

| Firma | Chi può chiamarla | Cosa fa |
|---|---|---|
| `constructor(address gauntlet_)` | chi fa il deploy | Salva l'indirizzo di Gauntlet. |
| `creaIstanza(address studente) external payable returns (address istanza)` | solo Gauntlet (`soloGauntlet`), con `msg.value == COSTO_ISTANZA` | Crea una `IstanzaFinta` ed emette `IstanzaGenerata`. |
| `verifica(address istanza, address studente) external view returns (bool)` | chiunque | Restituisce `IstanzaFinta(istanza).risolta()`. |
| `nome() external pure returns (string memory)` | chiunque | "Livello finto". |
| `punti() external pure returns (uint256)` | chiunque | 100. |
| `gauntlet() view returns (address)` | chiunque | Indirizzo di Gauntlet. |
| `COSTO_ISTANZA() view returns (uint256)` | chiunque | 0.001 ether. |

**Eventi:**

```solidity
event IstanzaGenerata(address indexed studente, address istanza);
```

**Errori:**

```solidity
error SoloGauntlet();
error ImportoErrato();
```

---

## 10. Formato di indirizzi.json

```json
{
  "chainId": 31337,
  "gauntlet": "0x…", "attestato": "0x…",
  "livelli": [
    { "id": 0, "nome": "Il Caveau",      "fabbrica": "0x…", "slug": "caveau" },
    { "id": 1, "nome": "La Lotteria",    "fabbrica": "0x…", "slug": "lotteria" },
    { "id": 2, "nome": "Il Buono firmato","fabbrica": "0x…", "slug": "buono" },
    { "id": 3, "nome": "Il Salvadanaio", "fabbrica": "0x…", "slug": "salvadanaio" }
  ],
  "cassaforte": "0x…", "tagliaIngenua": "0x…", "tagliaSicura": "0x…"
}
```

- I file sono generati da `npm run deploy:local` e non si modificano a mano. `deployments/localhost.json` e `frontend/src/contratti/indirizzi.json` hanno lo stesso contenuto, nel formato qui sopra.
- `frontend/src/contratti/abi/<NomeContratto>.json` contiene solo l'array dell'ABI. I contratti sono nove: `Gauntlet`, `Attestato`, `FabbricaCaveau`, `FabbricaLotteria`, `FabbricaBuono`, `FabbricaSalvadanaio`, `Cassaforte`, `TagliaIngenua`, `TagliaSicura`.
- Gli indirizzi nel repository valgono per un nodo appena avviato, su cui il deploy è la prima operazione.
- `deployContratti(ethers)` in `scripts/deploy-contratti.ts` è la funzione da riusare negli altri script.

## 11. Account Hardhat usati (convenzione)

| Account | Ruolo |
|---|---|
| n. 0 | docente (deploy, ruolo `DOCENTE`, firmatario dei buoni) |
| n. 1 | studente della demo |
| n. 2 | secondo studente |
| n. 8 | destinatario dei buoni |
| n. 9 | bot |

## 12. Limiti noti

- **Il docente va considerato fidato.** Resta `DEFAULT_ADMIN_ROLE` e `DOCENTE` di Gauntlet, quindi può registrare un livello finto, con una `verifica` sempre `true`, e far ottenere punti e attestati senza una vera sfida. La rinuncia al ruolo su Attestato gli impedisce solo di coniare direttamente.
- **Un altro può risolvere l'istanza al posto dello studente.** `verifica` controlla lo stato dell'istanza, non chi l'ha attaccata. Solo lo studente può però consegnarla (`IstanzaNonTua`).
- **ETH forzati tra l'attacco e la consegna.** Chi li invia con `selfdestruct` può ancora far fallire la `verifica`. In Caveau e Buono deve riportare il saldo almeno alla soglia (`SOGLIA_SVUOTATO` o `importo`); nella Lotteria basta 1 wei, perché la sua `verifica` usa `== 0`. Nel Salvadanaio basta riportare il saldo a un multiplo di `QUOTA` che non superi `OBIETTIVO`. Il danno è limitato: la consegna fallita non fa revert e lo studente può creare un'altra istanza.
- **Taglia:** se la `rivela` resta in attesa troppo a lungo, chi copia può ancora vincere. Vedi "Rischi residui" in [docs/livelli/taglia.md](livelli/taglia.md#rischi-residui).
