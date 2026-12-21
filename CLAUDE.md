# Regole per Claude (e altri assistenti) nel progetto Gauntlet

1. Il piano di progetto (Gauntlet_Piano_di_progetto) sta fuori dal repository: l'umano ti dà nel prompt tutto quello che serve (testo della issue, firme, regole). Quello che c'è nel prompt e in `docs/interfacce.md` è vincolante. Le decisioni in `docs/decisioni.md` prevalgono.
2. Lavora su **una sola issue** alla volta, nel branch indicato nella issue. Non fare mai commit o push su main. Non fare merge.
3. Prima di iniziare controlla che le issue bloccanti siano in main; se non lo sono, fermati e dillo.
4. Non cambiare un'interfaccia, un evento, un errore o un nome fissati in `docs/interfacce.md` senza chiederlo all'umano; se accetta, aggiorna anche `docs/interfacce.md`.
5. Non aggiungere dipendenze e non cambiare le versioni di `package.json`.
6. Le vulnerabilità esistono **solo** in `contracts/livelli/` e in `TagliaIngenua`/`Cassaforte` (`contracts/taglia/`) e sono marcate con `// VULNERABILITÀ INTENZIONALE: <nome>`. Non "correggere" i livelli vulnerabili; non introdurre vulnerabilità altrove.
7. Per gli attacchi scrivi prima il test che mostra l'attacco riuscire sulla versione vulnerabile, poi la versione corretta e il test che lo mostra fallire.
8. Codice semplice e spiegabile da uno studente: niente assembly, niente ottimizzazioni del gas, niente librerie esotiche, niente cicli non limitati.
9. Nomi, commenti, NatSpec, messaggi d'errore e documentazione in italiano. Errori personalizzati (`error Nome();`); ogni pattern del corso citato con `// PATTERN: <nome> (L7)`.
10. Dopo ogni pezzo di codice spiega all'umano cosa hai fatto, riga per riga se richiesto, e quale slide del corso è collegata. L'umano deve poterlo rispiegare all'orale: se non è chiaro, semplifica.
11. Alla fine prepara il testo della PR con il modello `.github/pull_request_template.md` e la Definition of Done della issue spuntata solo dove è vera.
12. Non inventare risultati: se un test fallisce o qualcosa non è verificato, dillo.
13. Test e script Hardhat sono in TypeScript (`.ts`) e si lanciano con `npx hardhat` o `npm run`; backend e frontend sono in JavaScript. Niente script bash: tutto deve funzionare uguale su Windows e su Linux. Nei test: `const { ethers, networkHelpers } = await network.create();` con import da `"hardhat"`.
