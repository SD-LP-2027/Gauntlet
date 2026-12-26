import { ChartBar, Medal, RefreshCw, Trophy } from "lucide-react";
import { useEffect, useState } from "react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { descriviErrore } from "../componenti/StatoTransazione.jsx";
import {
  Comparsa,
  Indirizzo,
  Messaggio,
  Pulsante,
  Scheda,
  Scheletro,
  StatoVuoto,
  TitoloPagina,
  abbrevia,
} from "../componenti/ui.jsx";

/** Quanti studenti mostrare nel grafico. */
const RIGHE_GRAFICO = 10;

/**
 * Aspetto dei tre gradini del podio, dal primo al terzo. Su schermi larghi order mette
 * il primo al centro; su quelli stretti restano in ordine, uno sotto l'altro.
 */
const GRADINI = [
  { colore: "text-oro", gradino: "border-oro/40 bg-oro/10 sm:h-28", ordine: "sm:order-2" },
  { colore: "text-argento", gradino: "border-argento/40 bg-argento/10 sm:h-20", ordine: "sm:order-1" },
  { colore: "text-bronzo", gradino: "border-bronzo/40 bg-bronzo/10 sm:h-14", ordine: "sm:order-3" },
];

/**
 * Ricostruisce la classifica dagli eventi ConsegnaRiuscita.
 *
 * @param {import("ethers").Contract} gauntlet Contratto Gauntlet.
 * @returns {Promise<{ studente: string, punti: bigint, puntiContratto: bigint }[]>} Le righe, dai punti più alti.
 */
export async function leggiClassifica(gauntlet) {
  // Senza altri parametri si parte dal blocco 0: va bene su una rete locale, che ha pochi blocchi.
  // Su una rete pubblica si partirebbe dal blocco del deploy.
  const eventi = await gauntlet.queryFilter(gauntlet.filters.ConsegnaRiuscita());

  const somme = new Map();
  for (const { args } of eventi) {
    // Una seconda consegna dello stesso livello ha punti 0: non cambia la somma.
    somme.set(args.studente, (somme.get(args.studente) ?? 0n) + args.punti);
  }

  const righe = await Promise.all(
    [...somme].map(async ([studente, punti]) => ({
      studente,
      punti,
      puntiContratto: await gauntlet.punteggio(studente),
    })),
  );
  // sort vuole un number, non un bigint. A pari punti resta prima chi ha consegnato per primo.
  return righe.sort((a, b) => Number(b.punti - a.punti));
}

/**
 * Podio dei primi tre; con uno o due studenti ci sono solo i loro gradini.
 *
 * @param {object} props
 * @param {{ studente: string, punti: bigint }[]} props.righe Righe della classifica, almeno una.
 * @param {string} props.indirizzo Indirizzo dell'utente connesso.
 * @returns {JSX.Element}
 */
function Podio({ righe, indirizzo }) {
  return (
    <ol className="flex flex-col justify-center gap-4 sm:flex-row sm:items-end">
      {righe.slice(0, GRADINI.length).map(({ studente, punti }, indice) => {
        const { colore, gradino, ordine } = GRADINI[indice];
        return (
          <li key={studente} className={`w-full text-center sm:max-w-52 ${ordine}`}>
            <Comparsa ordine={indice + 1}>
              <Medal className={`mx-auto size-10 ${colore}`} aria-hidden="true" />
              <div className="mt-2">
                <Indirizzo valore={studente} />
                {studente === indirizzo && <strong className="text-ciano"> (tu)</strong>}
              </div>
              <p className="mt-1 mb-3 font-titolo font-bold">{`${punti} punti`}</p>
              <div className={`grid place-items-center rounded-t-xl border border-b-0 py-2 ${gradino}`}>
                <span className={`font-titolo text-2xl font-bold ${colore}`}>{indice + 1}</span>
              </div>
            </Comparsa>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Grafico a barre orizzontali dei primi 10. Usa le righe già lette: nessuna lettura in più.
 *
 * @param {object} props
 * @param {{ studente: string, punti: bigint }[]} props.righe Righe della classifica.
 * @param {string} props.indirizzo Indirizzo dell'utente connesso: la sua barra è ciano.
 * @returns {JSX.Element}
 */
function GraficoPunti({ righe, indirizzo }) {
  const barre = righe.slice(0, RIGHE_GRAFICO).map(({ studente, punti }) => ({
    studente,
    // recharts vuole un number, non un bigint.
    punti: Number(punti),
    fill: studente === indirizzo ? "var(--color-ciano)" : "url(#gradiente-barre)",
  }));
  return (
    <ResponsiveContainer width="100%" height={barre.length * 44 + 40}>
      <BarChart data={barre} layout="vertical" margin={{ top: 0, right: 24, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id="gradiente-barre">
            <stop offset="0" stopColor="var(--color-viola)" />
            <stop offset="1" stopColor="var(--color-ciano)" />
          </linearGradient>
        </defs>
        <XAxis
          type="number"
          allowDecimals={false}
          axisLine={false}
          tickLine={false}
          tick={{ fill: "var(--color-testo-tenue)", fontSize: 12 }}
        />
        {/* La chiave è l'indirizzo intero: due indirizzi con la stessa abbreviazione restano distinti. */}
        <YAxis
          type="category"
          dataKey="studente"
          width={150}
          axisLine={false}
          tickLine={false}
          tick={{ fill: "var(--color-testo)", fontSize: 12, fontFamily: "var(--font-mono)" }}
          tickFormatter={(studente) => (studente === indirizzo ? `${abbrevia(studente)} (tu)` : abbrevia(studente))}
        />
        <Tooltip
          cursor={{ fill: "var(--color-viola)", fillOpacity: 0.1 }}
          contentStyle={{
            background: "var(--color-fondo)",
            border: "1px solid var(--color-bordo)",
            borderRadius: "0.75rem",
          }}
          itemStyle={{ color: "var(--color-testo)" }}
          labelStyle={{ color: "var(--color-testo-tenue)" }}
          labelFormatter={abbrevia}
          formatter={(punti) => [punti, "Punti"]}
        />
        <Bar dataKey="punti" barSize={18} radius={[0, 4, 4, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/**
 * Pagina Classifica: punti per indirizzo, ricostruiti dagli eventi. Non mostra
 * matricole: sono dati personali e questa pagina non usa il backend.
 *
 * @param {object} props Le stesse per tutte le pagine, passate da App.
 * @param {string} props.indirizzo Indirizzo dell'utente connesso (forma checksum).
 * @param {object} props.contratti
 *   Oggetti Contract restituiti da creaContratti (gauntlet, attestato, cassaforte, tagliaIngenua, tagliaSicura, livelli).
 * @param {import("ethers").JsonRpcSigner} props.signer Signer di MetaMask.
 * @returns {JSX.Element}
 */
export default function Classifica({ indirizzo, contratti, signer }) {
  // Righe della classifica; null finché non sono arrivate.
  const [righe, setRighe] = useState(null);
  const [errore, setErrore] = useState("");

  /** Rilegge la classifica dalla catena. */
  async function aggiorna() {
    setErrore("");
    try {
      setRighe(await leggiClassifica(contratti.gauntlet));
    } catch (e) {
      setErrore(descriviErrore(e));
    }
  }

  useEffect(() => {
    aggiorna();
  }, []);

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <TitoloPagina
          titolo="Classifica"
          icona={Trophy}
          sottotitolo="La classifica si ricostruisce dagli eventi ConsegnaRiuscita, perché il contratto non ha cicli né un elenco degli studenti. L'ultima colonna è il punteggio salvato nel contratto: deve coincidere."
        />
        <Pulsante variante="secondario" icona={RefreshCw} onClick={aggiorna}>
          Aggiorna
        </Pulsante>
      </div>
      {errore && <Messaggio tono="errore">{errore}</Messaggio>}
      {righe === null && !errore && (
        <div role="status" aria-label="Lettura degli eventi…" className="space-y-6">
          <Scheletro className="h-64" />
          <Scheletro className="h-64" />
        </div>
      )}
      {righe?.length === 0 && (
        <Scheda>
          <StatoVuoto icona={Trophy}>Nessuna consegna riuscita.</StatoVuoto>
        </Scheda>
      )}
      {righe?.length > 0 && (
        <>
          <Comparsa>
            <Scheda titolo="Podio" icona={Medal}>
              <Podio righe={righe} indirizzo={indirizzo} />
            </Scheda>
          </Comparsa>
          <Comparsa ordine={1}>
            <Scheda titolo="Punti dei primi 10" icona={ChartBar}>
              <GraficoPunti righe={righe} indirizzo={indirizzo} />
            </Scheda>
          </Comparsa>
          <Comparsa ordine={2}>
            <Scheda titolo="Tutti gli studenti" icona={Trophy}>
              <div className="overflow-x-auto">
                <table>
                  <thead>
                    <tr>
                      <th>Posizione</th>
                      <th>Indirizzo</th>
                      <th>Punti</th>
                      <th>Punti nel contratto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {righe.map((riga, indice) => (
                      <tr key={riga.studente} className={riga.studente === indirizzo ? "bg-ciano/10" : ""}>
                        <td>
                          <span className="flex items-center gap-2 font-titolo font-bold">
                            {indice + 1}
                            {indice < GRADINI.length && (
                              <Medal className={`size-4 ${GRADINI[indice].colore}`} aria-hidden="true" />
                            )}
                          </span>
                        </td>
                        <td className="whitespace-nowrap">
                          <Indirizzo valore={riga.studente} />
                          {riga.studente === indirizzo && <strong className="text-ciano"> (tu)</strong>}
                        </td>
                        <td>{riga.punti.toString()}</td>
                        <td>{riga.puntiContratto.toString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Scheda>
          </Comparsa>
        </>
      )}
    </section>
  );
}
