import { Activity, Award, CheckCircle2, Layers, Plus, Star, Target, Trophy, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { descriviErrore } from "../componenti/StatoTransazione.jsx";
import {
  Etichetta,
  IconaLivello,
  Indirizzo,
  Messaggio,
  Scheda,
  Statistica,
  VULNERABILITA_LIVELLI,
} from "../componenti/ui.jsx";
import { leggiClassifica } from "./Classifica.jsx";

/** Quante attività mostrare al massimo. */
const NUMERO_ATTIVITA = 6;

/** Icona e colore di ogni evento, con chiave = nome dell'evento di Gauntlet. */
const ASPETTO_EVENTI = {
  IstanzaCreata: { Icona: Plus, colore: "text-ciano" },
  ConsegnaRiuscita: { Icona: CheckCircle2, colore: "text-successo" },
  ConsegnaFallita: { Icona: XCircle, colore: "text-errore" },
};

/**
 * Scrive in italiano un evento di Gauntlet.
 *
 * @param {import("ethers").EventLog} evento Evento IstanzaCreata, ConsegnaRiuscita o ConsegnaFallita.
 * @param {{ id: number, nome: string }[]} livelli Livelli di indirizzi.json, per il nome.
 * @returns {string} Il testo da mostrare.
 */
function descriviEvento(evento, livelli) {
  const { idLivello, punti } = evento.args;
  const nomeLivello = livelli.find(({ id }) => id === Number(idLivello))?.nome ?? `Livello ${idLivello}`;
  if (evento.eventName === "IstanzaCreata") {
    return `Istanza creata – ${nomeLivello}`;
  }
  if (evento.eventName === "ConsegnaFallita") {
    return `Consegna non riuscita – ${nomeLivello}`;
  }
  // 0 punti: il livello era già risolto (stessa regola di Profilo).
  return punti > 0n ? `Livello risolto – +${punti} punti` : "Livello già risolto – nessun punto in più";
}

/**
 * Legge gli ultimi eventi dello studente, dal più recente.
 *
 * @param {string} indirizzo Indirizzo dello studente.
 * @param {object} contratti Contratti restituiti da creaContratti.
 * @returns {Promise<{ chiave: string, tipo: string, testo: string, blocco: number }[]>} Al massimo NUMERO_ATTIVITA.
 */
async function leggiAttivita(indirizzo, { gauntlet, livelli }) {
  const eventi = [
    ...(await gauntlet.queryFilter(gauntlet.filters.IstanzaCreata(indirizzo), 0)),
    ...(await gauntlet.queryFilter(gauntlet.filters.ConsegnaRiuscita(indirizzo), 0)),
    ...(await gauntlet.queryFilter(gauntlet.filters.ConsegnaFallita(indirizzo), 0)),
  ];
  // Nello stesso blocco conta l'ordine degli eventi (index).
  eventi.sort((a, b) => b.blockNumber - a.blockNumber || b.index - a.index);
  return eventi.slice(0, NUMERO_ATTIVITA).map((evento) => ({
    chiave: `${evento.transactionHash}-${evento.index}`,
    tipo: evento.eventName,
    testo: descriviEvento(evento, livelli),
    blocco: evento.blockNumber,
  }));
}

/**
 * Legge dai contratti tutti i dati della pagina. Solo letture: nessuna transazione.
 *
 * @param {string} indirizzo Indirizzo dello studente.
 * @param {object} contratti Contratti restituiti da creaContratti.
 * @returns {Promise<{ inPausa: boolean, punteggio: bigint, risolti: boolean[], attestati: bigint,
 *   posizione: number | null, classificati: number, attivita: object[] }>}
 *   risolti ha un elemento per livello (l'indice è l'id); posizione è null se lo studente non ha punti.
 */
async function leggiPanoramica(indirizzo, contratti) {
  const { gauntlet, attestato } = contratti;

  const risolti = [];
  const numero = await gauntlet.numeroLivelli();
  for (let id = 0; id < numero; id++) {
    risolti.push(await gauntlet.risolto(indirizzo, id));
  }

  const punteggio = await gauntlet.punteggio(indirizzo);
  const classifica = await leggiClassifica(gauntlet);
  const indice = classifica.findIndex(({ studente }) => studente === indirizzo);

  return {
    inPausa: await gauntlet.paused(),
    punteggio,
    risolti,
    attestati: await attestato.balanceOf(indirizzo),
    posizione: punteggio > 0n && indice !== -1 ? indice + 1 : null,
    classificati: classifica.length,
    attivita: await leggiAttivita(indirizzo, contratti),
  };
}

/**
 * Sagome grigie che occupano il posto dei dati durante la lettura.
 *
 * @returns {JSX.Element}
 */
function Scheletri() {
  const sagoma = "rounded-2xl border border-bordo bg-superficie motion-safe:animate-pulse";
  return (
    <div aria-label="Caricamento della panoramica" className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className={`h-28 ${sagoma}`} />
        <div className={`h-28 ${sagoma}`} />
        <div className={`h-28 ${sagoma}`} />
        <div className={`h-28 ${sagoma}`} />
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <div className={`h-80 ${sagoma}`} />
        <div className={`h-80 ${sagoma}`} />
      </div>
    </div>
  );
}

/**
 * Pagina Panoramica: riassume i progressi dello studente (punteggio, livelli risolti,
 * attestati, posizione in classifica, ultime attività) e dice se Gauntlet è in pausa.
 *
 * @param {object} props Le stesse per tutte le pagine, passate da App.
 * @param {string} props.indirizzo Indirizzo dell'utente connesso (forma checksum).
 * @param {object} props.contratti
 *   Oggetti Contract restituiti da creaContratti (gauntlet, attestato, cassaforte, tagliaIngenua, tagliaSicura, livelli).
 * @param {import("ethers").JsonRpcSigner} props.signer Signer di MetaMask.
 * @returns {JSX.Element}
 */
export default function Panoramica({ indirizzo, contratti, signer }) {
  // Dati letti da leggiPanoramica; null finché la lettura non è finita.
  const [dati, setDati] = useState(null);
  const [errore, setErrore] = useState("");

  // App ricrea la pagina ogni volta che si apre: i dati si rileggono tornando qui.
  useEffect(() => {
    async function carica() {
      try {
        setDati(await leggiPanoramica(indirizzo, contratti));
        setErrore("");
      } catch (e) {
        setErrore(descriviErrore(e));
      }
    }
    carica();
  }, []);

  /** Disegna le quattro statistiche, i livelli e le ultime attività. */
  function mostraDati() {
    const totale = dati.risolti.length;
    const numeroRisolti = dati.risolti.filter((risolto) => risolto).length;
    const percentuale = totale === 0 ? 0 : Math.round((numeroRisolti / totale) * 100);

    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Statistica etichetta="Punteggio" valore={dati.punteggio.toString()} icona={Star} nota="punti" />
          <Statistica etichetta="Livelli risolti" valore={`${numeroRisolti} / ${totale}`} icona={Target} />
          <Statistica etichetta="Attestati" valore={dati.attestati.toString()} icona={Award} nota="non trasferibili" />
          <Statistica
            etichetta="Posizione in classifica"
            valore={dati.posizione === null ? "—" : `n° ${dati.posizione} su ${dati.classificati}`}
            icona={Trophy}
            nota={dati.posizione === null ? "risolvi un livello per entrare" : undefined}
          />
        </div>

        <div className="grid items-start gap-6 xl:grid-cols-2">
          <Scheda titolo="I tuoi livelli" icona={Layers}>
            <div className="mb-2 flex justify-between text-sm text-testo-tenue">
              <span>Avanzamento</span>
              <span>{percentuale}%</span>
            </div>
            <div
              role="progressbar"
              aria-label="Livelli risolti"
              aria-valuenow={percentuale}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-2 overflow-hidden rounded-full bg-fondo"
            >
              <div
                className="h-full rounded-full bg-linear-to-r from-viola to-ciano"
                style={{ width: `${percentuale}%` }}
              />
            </div>
            <ul className="mt-4 divide-y divide-bordo">
              {contratti.livelli.map(({ id, nome, slug }) => (
                <li key={id} className="flex items-center gap-3 py-3">
                  <IconaLivello slug={slug} />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{nome}</p>
                    {/* Come in Sfide: la vulnerabilità svela quasi la soluzione, si mostra solo a livello risolto. */}
                    {dati.risolti[id] && <p className="text-sm text-testo-tenue">{VULNERABILITA_LIVELLI[slug]}</p>}
                  </div>
                  <Etichetta tono={dati.risolti[id] ? "successo" : "neutro"}>
                    {dati.risolti[id] ? "Risolto" : "Da risolvere"}
                  </Etichetta>
                </li>
              ))}
            </ul>
          </Scheda>

          <Scheda titolo="Ultime attività" icona={Activity}>
            {dati.attivita.length === 0 ? (
              <p className="text-sm text-testo-tenue">Nessuna attività: inizia dalla pagina Sfide.</p>
            ) : (
              <ul className="divide-y divide-bordo">
                {dati.attivita.map(({ chiave, tipo, testo, blocco }) => {
                  const { Icona, colore } = ASPETTO_EVENTI[tipo];
                  return (
                    <li key={chiave} className="flex items-center gap-3 py-3 text-sm">
                      <Icona className={`size-5 shrink-0 ${colore}`} aria-hidden="true" />
                      <span className="flex-1">{testo}</span>
                      <span className="shrink-0 text-xs text-testo-tenue">blocco {blocco}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Scheda>
        </div>
      </div>
    );
  }

  return (
    <section>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <img src="/logo.png" alt="" className="size-16" />
        <div className="flex-1">
          <h1 className="text-2xl font-bold">Bentornato</h1>
          <div className="text-testo-tenue">
            <Indirizzo valore={indirizzo} />
          </div>
        </div>
        {dati !== null && (
          <Etichetta tono={dati.inPausa ? "attenzione" : "successo"}>
            {dati.inPausa ? "Gauntlet in pausa" : "Gauntlet attivo"}
          </Etichetta>
        )}
      </div>
      {errore && <Messaggio tono="errore">{errore}</Messaggio>}
      {dati === null && !errore && <Scheletri />}
      {dati !== null && mostraDati()}
    </section>
  );
}
