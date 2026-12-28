/**
 * Titolo e testo della sfida di ogni livello, con chiave = slug di indirizzi.json.
 *
 * Ogni testo è copiato dalla sezione "La sfida" di docs/livelli/<slug>.md, senza la
 * formattazione Markdown; "\n\n" separa due paragrafi. Se si cambia quella sezione va
 * aggiornato anche questo file. Le parti che seguono (attacco e correzione) non si
 * copiano: la pagina non deve svelare la soluzione.
 *
 * @type {Record<string, { titolo: string, sfida: string }>}
 */
export const DESCRIZIONI = {
  caveau: {
    titolo: "Il Caveau",
    sfida:
      "Il Caveau custodisce gli ETH di chi li deposita: con deposita versi, con preleva riprendi tutto il tuo saldo. Nella tua istanza ci sono già 0.001 ether, che non sono tuoi." +
      "\n\n" +
      "Obiettivo: svuota il Caveau (deve restare meno di 0.0001 ether), poi consegna l'istanza a Gauntlet. Il codice è pubblico: leggi con attenzione cosa fa preleva, e in quale ordine.",
  },
  lotteria: {
    titolo: "La Lotteria",
    sfida:
      "La Lotteria ha un montepremi di 0.001 ether. Ogni giocata costa 0.0001 ether (PUNTATA): scegli un numero da 0 a 99 e chiama gioca(numero). Se il tuo numero è uguale a quello estratto, la Lotteria ti manda tutto il suo saldo." +
      "\n\n" +
      "Una probabilità su cento? Leggi bene come viene estratto il numero. Obiettivo: svuota la Lotteria, cioè porta il suo saldo a 0. Poi consegna l'istanza a Gauntlet.",
  },
  buono: {
    titolo: "Il Buono firmato",
    sfida:
      "Il contratto custodisce un fondo in ETH e paga i buoni firmati dal docente: chi presenta destinatario, importo e firma a riscatta fa partire il pagamento. Un buono da 0.0001 ether è già stato riscattato alla creazione della tua istanza, che ora ha 0.0009 ether." +
      "\n\n" +
      "Obiettivo: svuota l'istanza (deve restare meno di un buono, cioè meno di 0.0001 ether), poi consegnala a Gauntlet. Non hai la chiave del docente e non ti serve. Il codice è pubblico: chiediti che cosa dice davvero la firma, e che cosa non dice.",
  },
  salvadanaio: {
    titolo: "Il Salvadanaio",
    sfida:
      "Il Salvadanaio si riempie con versa, una quota da 0.0001 ether alla volta. Quando contiene 0.002 ether chiunque può chiamare rompi, e tutto il contenuto arriva a te, che sei il beneficiario. La tua istanza nasce già con 0.001 ether, cioè 10 quote su 20." +
      "\n\n" +
      "Obiettivo: questa volta non devi prendere gli ETH. Fai in modo che il Salvadanaio non si possa più rompere, poi consegna l'istanza a Gauntlet. Il codice è pubblico: leggi con attenzione quale condizione controlla rompi.",
  },
};

/**
 * Restituisce la descrizione di un livello.
 *
 * @param {string | undefined} slug Slug del livello; undefined se il livello non è in
 *   indirizzi.json, per esempio perché il docente l'ha registrato dopo il deploy.
 * @returns {{ titolo: string, sfida: string }} La descrizione, oppure un testo generico.
 */
export function descrizioneDi(slug) {
  return DESCRIZIONI[slug] ?? { titolo: "Livello senza descrizione", sfida: "Descrizione non disponibile." };
}
