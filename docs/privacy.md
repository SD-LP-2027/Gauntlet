# Privacy e GDPR

La blockchain non dimentica, mentre il GDPR riconosce il diritto alla cancellazione. Gauntlet risolve il conflitto tenendo il dato che identifica lo studente, la matricola, **fuori dalla catena**.

È la strada indicata nella Lezione 10 del corso (p. 466-483) e dal Comitato europeo per la protezione dei dati, che nelle [linee guida 02/2025 sulla blockchain](https://www.edpb.europa.eu/system/files/2026-07/edpb_guidelines_202502_blockchain_v2_en.pdf) sconsiglia di scrivere dati personali sulla catena, anche se cifrati o ridotti a un hash.

Gauntlet gira solo in locale, con account e matricole di prova. Questo documento descrive cosa fa il codice e cosa servirebbe per un uso reale con studenti veri.

## Quali dati e dove

| Dato | Dove | Chi lo vede | Si può cancellare? |
|---|---|---|---|
| Matricola, collegata all'indirizzo | `backend/data/registro.json` | Lo studente e il docente | Sì, dalla pagina Profilo |
| Indirizzo Ethereum | Catena e backend | Tutti, sulla catena | Non dalla catena |
| Punti, attestati, istanze, tentativi falliti | Catena | Tutti | No |
| Nonce e sessioni | Memoria del backend | Nessuno | Spariscono al riavvio |
| Token di sessione | `sessionStorage` del browser | Lo studente | Sì, con Esci o chiudendo la scheda |
| Parola e sale della taglia | `localStorage` del browser | Lo studente | Sì, dai dati del sito nel browser |

Non si chiedono nome, cognome, email o altri dati.

## Un indirizzo Ethereum è un dato personale?

Sì, se può essere ricondotto a una persona. È un dato **pseudonimo** (art. 4.5 e considerando 26): da solo non dice chi sei, ma lo dice a chi conosce il collegamento. Il registro delle matricole è proprio quel collegamento, quindi è il dato da proteggere di più.

Per lo stesso motivo punti e attestati sulla catena non sono anonimi finché qualcuno sa di chi è l'indirizzo.

## I principi applicati

| Principio | Come lo applica Gauntlet |
|---|---|
| Minimizzazione (art. 5.1.c) | Si chiede solo la matricola, e solo a chi vuole salvarla: per giocare non serve |
| Limitazione della conservazione (art. 5.1.e) | Lo studente cancella quando vuole. Non c'è una scadenza automatica: a fine corso il registro va eliminato a mano |
| Protezione fin dalla progettazione (art. 25) | Nessuna funzione dei contratti accetta la matricola. L'elenco completo è riservato al docente e il sito lo carica solo su richiesta |
| Diritto alla cancellazione (art. 17) | `DELETE /api/registro/me` toglie dal file la riga dello studente |
| Sicurezza (art. 32) | Accesso con firma e token, file escluso da Git, nessun dato personale nei log. Mancano HTTPS e cifratura del file, necessari in un uso reale |
| Decisioni automatizzate (art. 22) | I punti sono automatici, ma Gauntlet è uno strumento di esercitazione: un eventuale voto deve deciderlo una persona |

## Cosa succede quando si cancella la matricola

1. Il backend elimina la riga dal registro.
2. Punti e attestati restano sulla catena, legati all'indirizzo.
3. Gauntlet non può più ricondurli allo studente.

La cancellazione ha un limite: chi conosceva già il collegamento, per esempio perché ha letto l'elenco prima, può ancora usarlo. Per questo conviene un account dedicato al corso, diverso da quello usato altrove.

## Ruoli e base giuridica in un uso reale

- **Titolare (art. 4.7):** sarebbe l'università, che decide scopi e mezzi del trattamento.
- **Base giuridica (art. 6):** per un'attività didattica dell'ateneo sarebbe il compito di interesse pubblico (art. 6.1.e). Se la partecipazione fosse facoltativa si potrebbe usare il consenso.
- **Informativa (art. 13):** andrebbe data agli studenti prima di raccogliere la matricola. Oggi la pagina Profilo spiega dove finisce la matricola e che l'indirizzo è un dato pseudonimo, ma non è un'informativa completa.

## Valutazione d'impatto semplificata

Segue lo schema di una DPIA (art. 35; Lezione 10, p. 182-241) in forma ridotta. I livelli sono una stima degli autori.

| Rischio | Probabilità | Impatto | Misure | Residuo |
|---|---|---|---|---|
| Collegare un indirizzo a una persona | Media | Medio | Collegamento solo fuori catena, account dedicato al corso | Medio-basso |
| Fuga del registro | Bassa | Alto | Accesso solo al docente, file escluso da Git, nessun dato nei log. Il file non è cifrato | Medio |
| Classifica vissuta come pressione | Media | Basso | Solo indirizzi, mai matricole o nomi | Basso |
| Dati personali scritti sulla catena per errore | Bassa | Alto | Nessun campo di testo libero per gli studenti | Basso |
| Conservazione oltre il necessario | Media | Medio | Cancellazione in autonomia; a fine corso il registro va eliminato a mano | Medio-basso |

## Dove verificarlo nel codice

| Affermazione | File | Test |
|---|---|---|
| Lo studente legge, sostituisce e cancella solo la propria riga | `backend/registro.js` | `backend/test/registro.test.js` |
| Solo il docente legge l'elenco completo | `backend/registro.js` | `backend/test/registro.test.js` |
| Gli errori non stampano dati | `backend/server.js` | `backend/test/auth.test.js`, `backend/test/registro.test.js` |
| Il registro non finisce su Git | `.gitignore` | Nessuno: basta leggere il file |

## Cosa servirebbe prima di usarlo con studenti veri

- HTTPS e cifratura del registro.
- Informativa completa e tempi di conservazione scritti, con cancellazione automatica a fine corso.
- Controllo che la matricola sia davvero di chi la inserisce.
- Una DPIA completa, con il responsabile della protezione dei dati dell'ateneo.
- Una valutazione sul tipo di rete: le slide invitano a chiedersi se la blockchain serva davvero (Lezione 10, p. 473) e a preferire reti con accesso controllato (p. 467).

## Riferimenti

- [Regolamento (UE) 2016/679 (GDPR)](https://eur-lex.europa.eu/eli/reg/2016/679/oj)
- [EDPB, Guidelines 02/2025, versione 2.0 del 7 luglio 2026](https://www.edpb.europa.eu/system/files/2026-07/edpb_guidelines_202502_blockchain_v2_en.pdf)
- Corso di Sicurezza dei Dati, Lezione 10. I numeri di pagina sono quelli del PDF.
