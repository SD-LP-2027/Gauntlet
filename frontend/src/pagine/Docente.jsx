import { isAddress } from "ethers";
import { useEffect, useState } from "react";
import StatoTransazione, { descriviErrore, eseguiTransazione } from "../componenti/StatoTransazione.jsx";
import { richiesta } from "../servizi/api.js";

/**
 * Pagina Docente: registra un livello, attiva/disattiva i livelli, pausa/riprendi ed elenco delle matricole.
 *
 * Compare nel menu solo per chi ha il ruolo DOCENTE, ma è una comodità: la protezione
 * vera è onlyRole(DOCENTE) nel contratto e la risposta 403 nel backend.
 *
 * @param {object} props Le stesse per tutte le pagine, passate da App.
 * @param {string} props.indirizzo Indirizzo dell'utente connesso (forma checksum).
 * @param {object} props.contratti
 *   Oggetti Contract restituiti da creaContratti (gauntlet, attestato, cassaforte, tagliaIngenua, tagliaSicura, livelli).
 * @param {import("ethers").JsonRpcSigner} props.signer Signer di MetaMask.
 * @returns {JSX.Element}
 */
export default function Docente({ indirizzo, contratti, signer }) {
  const { gauntlet } = contratti;
  // Dati letti dalla catena: { livelli, inPausa }; null finché non sono arrivati.
  const [dati, setDati] = useState(null);
  const [errore, setErrore] = useState("");
  const [stato, setStato] = useState(null);
  const [fabbrica, setFabbrica] = useState("");
  // Dati personali: solo in questo stato, mai in localStorage, sessionStorage o console. null = non ancora chiesti.
  const [matricole, setMatricole] = useState(null);
  const [erroreMatricole, setErroreMatricole] = useState("");

  /** Rilegge dalla catena i livelli e la pausa. */
  async function aggiorna() {
    setErrore("");
    try {
      // Dagli eventi e non da indirizzi.json, che non contiene i livelli registrati dopo il deploy.
      const eventi = await gauntlet.queryFilter(gauntlet.filters.LivelloRegistrato());
      const livelli = await Promise.all(
        eventi.map(async ({ args }) => ({
          id: args.idLivello,
          nome: args.nome,
          fabbrica: args.fabbrica,
          attivo: (await gauntlet.livelli(args.idLivello)).attivo,
        })),
      );
      setDati({ livelli, inPausa: await gauntlet.paused() });
    } catch (e) {
      setErrore(descriviErrore(e));
    }
  }

  useEffect(() => {
    aggiorna();
  }, []);

  /** Esegue una transazione e poi rilegge i dati, qualunque sia l'esito. */
  async function esegui(invia) {
    await eseguiTransazione(invia, setStato);
    await aggiorna();
  }

  // PATTERN: Access Restriction (L7)
  // Se chi chiama non è docente, le simulazioni qui sotto falliscono con AccessControlUnauthorizedAccount.

  /** Attiva o disattiva un livello. */
  async function impostaAttivo(id, attivo) {
    await gauntlet.impostaAttivo.staticCall(id, attivo);
    return gauntlet.impostaAttivo(id, attivo);
  }

  /** Registra la fabbrica scritta nel campo, dopo due controlli che danno messaggi chiari. */
  async function registra() {
    const nuova = fabbrica.trim();
    if (!isAddress(nuova)) {
      throw new Error("Indirizzo non valido: servono 0x e 40 cifre esadecimali.");
    }
    if ((await signer.provider.getCode(nuova)) === "0x") {
      throw new Error("A questo indirizzo non c'è nessun contratto.");
    }
    await gauntlet.registraLivello.staticCall(nuova);
    return gauntlet.registraLivello(nuova);
  }

  // PATTERN: Emergency Stop (L7)
  /** Mette in pausa Gauntlet, oppure toglie la pausa se c'è già. */
  async function cambiaPausa() {
    const funzione = dati.inPausa ? gauntlet.riprendi : gauntlet.pausa;
    await funzione.staticCall();
    return funzione();
  }

  /** Chiede al backend l'elenco delle matricole, solo quando il docente preme il pulsante. */
  async function mostraMatricole() {
    setErroreMatricole("");
    setMatricole(null);
    try {
      setMatricole(await richiesta("/api/registro"));
    } catch (e) {
      setErroreMatricole(e.message);
    }
  }

  const inAttesa = stato?.stato === "in attesa";

  return (
    <section>
      <h2>Docente</h2>
      <button onClick={aggiorna}>Aggiorna</button>
      {errore && <p className="errore">{errore}</p>}
      <StatoTransazione stato={stato} />

      {dati === null ? (
        !errore && <p>Lettura dei livelli…</p>
      ) : (
        <>
          <h3>Livelli</h3>
          <table>
            <thead>
              <tr>
                <th>Id</th>
                <th>Nome</th>
                <th>Fabbrica</th>
                <th>Stato</th>
                <th>Azione</th>
              </tr>
            </thead>
            <tbody>
              {dati.livelli.map((livello) => (
                <tr key={livello.id.toString()}>
                  <td>{livello.id.toString()}</td>
                  <td>{livello.nome}</td>
                  <td className="indirizzo">{livello.fabbrica}</td>
                  <td>{livello.attivo ? "attivo" : "non attivo"}</td>
                  <td>
                    <button
                      onClick={() => esegui(() => impostaAttivo(livello.id, !livello.attivo))}
                      disabled={inAttesa}
                    >
                      {livello.attivo ? "Disattiva" : "Attiva"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <h3>Registra livello</h3>
          <label>
            Indirizzo della fabbrica:{" "}
            <input size="44" value={fabbrica} onChange={(evento) => setFabbrica(evento.target.value)} />
          </label>{" "}
          <button onClick={() => esegui(registra)} disabled={inAttesa}>
            Registra
          </button>
          <p className="nota">
            Se compare "execution reverted (no data present; likely require(false) occurred", a quell'indirizzo c'è un
            contratto che non è una fabbrica di livelli.
          </p>

          <h3>Pausa</h3>
          <p>
            Gauntlet è {dati.inPausa ? "in pausa" : "attivo"}.{" "}
            <button onClick={() => esegui(cambiaPausa)} disabled={inAttesa}>
              {dati.inPausa ? "Riprendi" : "Pausa"}
            </button>
          </p>
          <p className="nota">La pausa blocca la creazione (creaIstanza) e la consegna (consegna) delle istanze.</p>
        </>
      )}

      <h3>Matricole</h3>
      <button onClick={mostraMatricole}>Mostra matricole</button>
      {erroreMatricole && <p className="errore">{erroreMatricole}</p>}
      {matricole?.length === 0 && <p>Nessuna matricola registrata.</p>}
      {matricole?.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Indirizzo</th>
              <th>Matricola</th>
            </tr>
          </thead>
          <tbody>
            {matricole.map((riga) => (
              <tr key={riga.indirizzo}>
                <td className="indirizzo">{riga.indirizzo}</td>
                <td>{riga.matricola}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
