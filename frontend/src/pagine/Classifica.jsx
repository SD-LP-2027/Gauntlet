import { useEffect, useState } from "react";
import { descriviErrore } from "../componenti/StatoTransazione.jsx";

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
    <section>
      <h2>Classifica</h2>
      <p className="nota">
        La classifica si ricostruisce dagli eventi ConsegnaRiuscita, perché il contratto non ha cicli né un elenco degli
        studenti. L'ultima colonna è il punteggio salvato nel contratto: deve coincidere.
      </p>
      <button onClick={aggiorna}>Aggiorna</button>
      {errore && <p className="errore">{errore}</p>}
      {righe === null && !errore && <p>Lettura degli eventi…</p>}
      {righe?.length === 0 && <p>Nessuna consegna riuscita.</p>}
      {righe?.length > 0 && (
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
              <tr key={riga.studente}>
                <td>{indice + 1}</td>
                <td>
                  <span className="indirizzo">{riga.studente}</span>
                  {riga.studente === indirizzo && <strong> (tu)</strong>}
                </td>
                <td>{riga.punti.toString()}</td>
                <td>{riga.puntiContratto.toString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
