# Demo della taglia: il bot di front-running

Due scenari con lo stesso bot: su `TagliaIngenua` ruba il premio allo studente, su `TagliaSicura` no. La spiegazione dei contratti è in [docs/livelli/taglia.md](livelli/taglia.md).

## Come avviarla

1. Nella cartella del repository: `npm ci`.
2. Primo terminale, da lasciare aperto: `npm run node`.
3. Secondo terminale: `npm run demo:taglia`.

La demo dura circa 25 secondi e termina da sola. Si può ripetere sullo stesso nodo: ogni volta fa un deploy nuovo.

**Piano B:** `npm run demo:taglia:piano-b`, sempre con il nodo avviato. Dura pochi secondi e dà lo stesso risultato senza ascoltare la mempool: lo script consegna al bot la transazione dello studente e crea il blocco a mano. Si usa se il bot non riesce a collegarsi o non vede le transazioni. Mostra che conta la commissione e non l'ordine di arrivo; non mostra come il bot scopre le transazioni.

## Cosa dire a ogni passo

| Cosa si vede | Cosa dire |
|---|---|
| Preparazione | «Ci sono due taglie da 1 ether. Lo studente ha già trovato la parola segreta leggendo lo storage della Cassaforte. Il bot non la conosce: sta solo in ascolto.» |
| Scenario 1: lo studente invia `rispondi` | «La transazione non è ancora in un blocco: è in attesa, e la parola è scritta in chiaro nei suoi dati.» |
| `[BOT] Vedo in attesa…`, 10 gwei contro 1 gwei | «Il bot non capisce la parola. Copia gli stessi dati e paga una commissione dieci volte più alta.» |
| Blocco: BOT in posizione 0, STUDENTE fallita | «Il bot è arrivato dopo ma è stato eseguito prima. Lo studente trova la taglia già vinta: `TagliaGiaVinta`.» |
| Scenario 2, passo 1: lo studente invia `impegna` | «Adesso lo studente pubblica solo un hash. Dentro ci sono la parola, un sale casuale e il suo indirizzo.» |
| Blocco: BOT riuscita, STUDENTE riuscita | «Il bot copia anche questa e la sua transazione riesce. Però ha registrato a suo nome un hash che contiene l'indirizzo dello studente: non gli servirà.» |
| Scenario 2, passo 2: lo studente invia `rivela` | «L'impegno è già in un blocco, quindi ora la parola si può mostrare.» |
| Blocco: BOT in posizione 0 ma FALLITA, STUDENTE riuscita | «Il bot è passato davanti anche stavolta, ma il contratto ricalcola l'hash con il suo indirizzo e non torna: `ImpegnoNonValido`. Vince lo studente.» |
| Riepilogo | «Stesso bot, stessa tecnica, due risultati diversi. Il commit-reveal non impedisce il sorpasso: lo rende inutile, a meno che la rivela resti in attesa per 3 blocchi o più.» |

## Come funziona il bot

`scripts/bot-frontrunner.ts` fa quattro cose:

1. **Ascolta:** è collegato al nodo con un WebSocket, che gli comunica l'hash di ogni nuova transazione in attesa. Con l'hash chiede al nodo tutto il contenuto.
2. **Filtra:** tiene solo le transazioni dirette alle due taglie e scarta le proprie, altrimenti copierebbe le sue copie all'infinito.
3. **Copia:** stesso destinatario, stessi dati, stesso limite di gas. Il limite non si stima, perché la stima della `rivela` copiata fallirebbe e la transazione non partirebbe.
4. **Paga di più:** moltiplica per 10 sia la commissione di priorità sia la commissione massima. La seconda è il tetto della prima, quindi vanno alzate insieme.

La commissione di priorità va a chi produce il blocco, che quindi ha interesse a mettere prima chi paga di più. Nella demo lo studente paga sempre 1 gwei e il bot 10.

## Perché su TagliaSicura fallisce

- **L'indirizzo dentro l'impegno:** l'hash copiato vale solo per lo studente. Quando rivela il bot, il contratto usa l'indirizzo del bot e ottiene un hash diverso.
- **L'attesa minima:** quando il bot legge la parola nella `rivela` potrebbe creare un impegno suo, ma potrebbe usarlo solo `ATTESA_MINIMA` blocchi (3) dopo. In questa demo lo studente ha già vinto. Per questo, dopo l'impegno, la demo aspetta 3 blocchi prima di far rivelare lo studente.

I dettagli e i rischi residui sono in [docs/livelli/taglia.md](livelli/taglia.md).

## Semplificazioni rispetto a una rete vera

- Il nodo Hardhat ordina le transazioni per commissione. Su una rete vera l'ordine lo decide chi costruisce il blocco: pagare di più aiuta, ma non è una garanzia.
- Esistono canali privati che portano le transazioni a chi costruisce il blocco senza passare dalla mempool pubblica: un bot come questo non le vedrebbe.
- Il blocco ogni 4 secondi è scelto per la demo, per dare al bot il tempo di copiare e a chi guarda il tempo di leggere. Fuori dalla demo il nodo (`npm run node`) produce un blocco ogni 2 secondi, così l'attesa di TagliaSicura scorre anche nel browser; alla fine la demo rimette questo intervallo.
- Il bot lavora solo sul nodo locale, con un account di prova di Hardhat.

## Se qualcosa non va

- **Errore `HHE703`:** il nodo non è avviato. Lancia `npm run node` in un altro terminale.
- **Demo interrotta con Ctrl+C:** il nodo può restare con l'automine spento. Ferma il nodo, riavvialo e ripeti la demo.
- **`Esito inatteso`:** il vincitore non è quello previsto. Riavvia il nodo e riprova; se succede ancora, usa il piano B.
