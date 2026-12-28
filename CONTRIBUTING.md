# Come si lavora su Gauntlet

Il codice si scrive sempre con issue → branch → pull request → revisione dell'altro → merge. Su GitHub ci sono le issue di codice e quella della documentazione, ognuna con un solo responsabile; l'altro è il revisore. Il piano di progetto sta fuori dal repository.

## Protezione di main

Su GitHub: Settings → Rules → Rulesets → New branch ruleset, con destinazione `main` e nessuna eccezione (bypass) per gli amministratori:

- Richiedi una pull request prima del merge, con **1 approvazione**; le approvazioni decadono se arrivano nuovi commit.
- Richiedi che il controllo **test** (la CI) sia verde e che il branch sia aggiornato.
- Richiedi che tutte le conversazioni della revisione siano risolte.
- Vieta force push e cancellazione di main.

Il repository SD-LP-2027/Gauntlet è pubblico, quindi i ruleset sono gratuiti. Il controllo **test** si può scegliere solo dopo che la CI è partita almeno una volta.

## Ciclo di vita di una issue

1. **Prendi la issue:** su GitHub assegnala a te; nel file Excel delle issue (sul Drive) metti lo stato "In corso". Controlla che le issue bloccanti siano unite in main.
2. **Aggiorna main:** `git switch main && git pull`.
3. **Crea il branch** con il nome scritto nella issue: `git switch -c issue-3-gauntlet-core`.
4. **Lavora a commit piccoli**, ognuno con il formato `tipo(area): descrizione (#N)`. Tipi: `feat` (funzione nuova), `fix` (correzione), `test`, `docs`, `refactor`, `chore` (configurazione). Esempio: `feat(gauntlet): consegna con verifica e attestato (#3)`.
5. **Prima di ogni push:** `npx hardhat test` verde (e `npm --prefix backend test` se tocchi il backend).
6. **Push:** `git push -u origin issue-3-gauntlet-core`.
7. **Apri la PR** verso main con titolo `Issue3 – Gauntlet: registro dei livelli, istanze e consegna` e il modello .github/pull_request_template.md compilato, con `Closes #3`. Se il lavoro non è finito, aprila come bozza (draft).
8. **Revisione** dell'altro entro 24 ore (vedi "Revisione" qui sotto). Le correzioni si fanno con nuovi commit sullo stesso branch; dopo l'inizio della revisione niente force push.
9. **Conflitti con main:** `git fetch && git merge origin/main` sul branch, risolvi, test, push.
10. **Merge:** "Squash and merge" con messaggio `Issue3 – Gauntlet: … (#<numero PR>)`; poi "Delete branch". Nel file Excel: stato "Fatta" e numero della PR.
11. **Entrambi:** `git switch main && git pull`.

**Regole:** una issue = un branch = una PR. Le attività d'esame del piano non hanno issue: se producono file nel repository (per esempio le slide in `docs/slide/`), si aggiungono con una PR senza issue, titolo `A7 – …`, approvata dall'altro. Una PR non supera circa 400 righe modificate (esclusi file generati e lock). Non si modificano file di un'altra issue aperta senza accordo. Le PR che cambiano un'interfaccia aggiornano `docs/interfacce.md` nello stesso commit. Nessun segreto nel repository (`.env` ignorato).

## Revisione: cosa controlla il revisore

- [ ] Ho scaricato il branch e ho eseguito i test sul mio computer.
- [ ] Ogni punto della Definition of Done è soddisfatto davvero, non solo spuntato.
- [ ] Le firme coincidono con `docs/interfacce.md`.
- [ ] I pattern citati nei commenti sono quelli giusti (attenzione: checks-effects-interactions ≠ guard check).
- [ ] Nessuna vulnerabilità fuori da `contracts/livelli/` (e dalle parti volute di `contracts/taglia/`); nessun ciclo non limitato; errori personalizzati e NatSpec presenti.
- [ ] So spiegare a voce cosa fa ogni funzione, chi può chiamarla, cosa succede se la chiama qualcun altro e quale attacco previene. Se non so farlo, **non approvo**: scrivo le domande nella PR e l'autore risponde.

Esiti: "Approve" se tutto è a posto; "Request changes" con commenti precisi (file, riga, cosa cambiare) altrimenti.

## Tag

Quando l'ultima issue di una milestone è unita, Lorenzo crea il tag: `git switch main && git pull && git tag -a v0.1-nucleo -m "M1 Nucleo" && git push origin v0.1-nucleo`. Tag previsti: `v0.1-nucleo`, `v0.2-laboratorio`, `v0.3-applicazione`, `v0.9-rc`, `v1.0`. Esiste sempre una versione consegnabile.

## Definition of Done comune

Vale per **ogni** issue, in aggiunta alla sua DoD specifica:

1. Il codice compila senza avvisi (unica eccezione: `selfdestruct` in `Forzatore.sol`).
2. Tutti i test del repository sono verdi, in locale e in CI.
3. Ogni funzione pubblica o esterna ha NatSpec in italiano; ogni pattern del corso è citato con un commento `// PATTERN: <nome> (L7)`.
4. La documentazione toccata dalla issue è aggiornata nella stessa PR.
5. La PR è approvata dall'altro, le conversazioni sono risolte, il merge è "squash" e il branch è cancellato.
6. L'autore e il revisore sanno spiegare il codice a voce.
7. Lo stato nel file Excel delle issue è aggiornato.
