import { isAddress } from "ethers";
import {
  CirclePause,
  CirclePlay,
  Eye,
  GraduationCap,
  Layers,
  Pause,
  Play,
  Plus,
  Power,
  PowerOff,
  RefreshCw,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import StatoTransazione, { descriviErrore, eseguiTransazione } from "../componenti/StatoTransazione.jsx";
import {
  Comparsa,
  Etichetta,
  Indirizzo,
  Messaggio,
  Pulsante,
  Scheda,
  Scheletro,
  StatoVuoto,
  TitoloPagina,
} from "../componenti/ui.jsx";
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
    <section className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <TitoloPagina
          titolo="Docente"
          icona={GraduationCap}
          sottotitolo="Gestione dei livelli, della pausa e delle matricole."
        />
        <Pulsante variante="secondario" icona={RefreshCw} onClick={aggiorna}>
          Aggiorna
        </Pulsante>
      </div>
      {errore && <Messaggio tono="errore">{errore}</Messaggio>}

      {dati === null ? (
        !errore && (
          <div role="status" aria-label="Lettura dei livelli…" className="space-y-6">
            <Scheletro className="h-32" />
            <Scheletro className="h-72" />
          </div>
        )
      ) : (
        <>
          <Comparsa>
            <Scheda titolo="Pausa" icona={Pause}>
              <div className="flex flex-wrap items-center gap-4">
                {dati.inPausa ? (
                  <CirclePause className="size-12 shrink-0 text-attenzione" aria-hidden="true" />
                ) : (
                  <CirclePlay className="size-12 shrink-0 text-successo" aria-hidden="true" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-titolo text-lg font-bold">
                    Gauntlet è{" "}
                    <Etichetta tono={dati.inPausa ? "attenzione" : "successo"}>
                      {dati.inPausa ? "in pausa" : "attivo"}
                    </Etichetta>
                  </p>
                  <p className="mt-1 text-sm text-testo-tenue">
                    La pausa blocca la creazione (creaIstanza) e la consegna (consegna) delle istanze.
                  </p>
                </div>
                <Pulsante
                  variante={dati.inPausa ? "primario" : "pericolo"}
                  icona={dati.inPausa ? Play : Pause}
                  onClick={() => esegui(cambiaPausa)}
                  disabled={inAttesa}
                  grande
                >
                  {dati.inPausa ? "Riprendi" : "Pausa"}
                </Pulsante>
              </div>
            </Scheda>
          </Comparsa>

          <Comparsa ordine={1}>
            <Scheda titolo="Livelli" icona={Layers}>
              {dati.livelli.length === 0 ? (
                <StatoVuoto icona={Layers}>Nessun livello registrato.</StatoVuoto>
              ) : (
                <div className="overflow-x-auto">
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
                          <td className="font-titolo font-bold">{livello.id.toString()}</td>
                          <td className="font-medium whitespace-nowrap">{livello.nome}</td>
                          <td>
                            <Indirizzo valore={livello.fabbrica} />
                          </td>
                          <td className="whitespace-nowrap">
                            <Etichetta tono={livello.attivo ? "successo" : "errore"}>
                              {livello.attivo ? "attivo" : "disattivato"}
                            </Etichetta>
                          </td>
                          <td>
                            <Pulsante
                              variante={livello.attivo ? "pericolo" : "secondario"}
                              icona={livello.attivo ? PowerOff : Power}
                              onClick={() => esegui(() => impostaAttivo(livello.id, !livello.attivo))}
                              disabled={inAttesa}
                            >
                              {livello.attivo ? "Disattiva" : "Attiva"}
                            </Pulsante>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Scheda>
          </Comparsa>

          <Comparsa ordine={2}>
            <Scheda titolo="Registra livello" icona={Plus}>
              <div className="space-y-4">
                <div className="flex flex-wrap items-end gap-3">
                  <label className="min-w-0 flex-1 basis-72 text-sm text-testo-tenue">
                    Indirizzo della fabbrica:
                    <input
                      value={fabbrica}
                      onChange={(evento) => setFabbrica(evento.target.value)}
                      className="mt-1.5 block w-full font-mono text-base"
                    />
                  </label>
                  <Pulsante icona={Plus} onClick={() => esegui(registra)} disabled={inAttesa}>
                    Registra
                  </Pulsante>
                </div>
                <Messaggio tono="info">
                  Se compare "execution reverted (no data present; likely require(false) occurred", a quell'indirizzo
                  c'è un contratto che non è una fabbrica di livelli.
                </Messaggio>
              </div>
            </Scheda>
          </Comparsa>
        </>
      )}

      <Comparsa ordine={3}>
        <Scheda
          titolo="Matricole"
          icona={Users}
          azioni={
            <Pulsante variante="secondario" icona={Eye} onClick={mostraMatricole}>
              Mostra matricole
            </Pulsante>
          }
        >
          {erroreMatricole && <Messaggio tono="errore">{erroreMatricole}</Messaggio>}
          {matricole === null && !erroreMatricole && (
            <p className="text-sm text-testo-tenue">
              Sono dati personali: si leggono dal server solo quando premi il pulsante.
            </p>
          )}
          {matricole?.length === 0 && <StatoVuoto icona={Users}>Nessuna matricola registrata.</StatoVuoto>}
          {matricole?.length > 0 && (
            <div className="overflow-x-auto">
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
                      <td>
                        <Indirizzo valore={riga.indirizzo} />
                      </td>
                      <td className="font-mono">{riga.matricola}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Scheda>
      </Comparsa>

      {/* Resta in fondo alla finestra: si vede da qualunque scheda sia partita la transazione. */}
      {stato && (
        <div className="sticky bottom-4 z-10 rounded-xl bg-superficie shadow-lg shadow-black/40">
          <StatoTransazione stato={stato} />
        </div>
      )}
    </section>
  );
}
