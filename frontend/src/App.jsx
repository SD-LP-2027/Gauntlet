import { useEffect, useRef, useState } from "react";
import Accedi, { AvvisoRete } from "./pagine/Accedi.jsx";
import Classifica from "./pagine/Classifica.jsx";
import Docente from "./pagine/Docente.jsx";
import Profilo from "./pagine/Profilo.jsx";
import Sfide from "./pagine/Sfide.jsx";
import Taglia from "./pagine/Taglia.jsx";
import { esci, leggiSessione } from "./servizi/api.js";
import { creaContratti } from "./servizi/contratti.js";
import { connetti, reteGiusta } from "./servizi/wallet.js";

/** Voci del menu, nell'ordine: nome della pagina, testo del pulsante e componente da mostrare. */
const PAGINE = [
  { nome: "sfide", etichetta: "Sfide", Componente: Sfide },
  { nome: "profilo", etichetta: "Profilo", Componente: Profilo },
  { nome: "taglia", etichetta: "Taglia", Componente: Taglia },
  { nome: "classifica", etichetta: "Classifica", Componente: Classifica },
  { nome: "docente", etichetta: "Docente", Componente: Docente },
];

/**
 * Componente principale: tiene lo stato dell'applicazione e disegna il layout.
 * Senza una sessione valida mostra solo Accedi; dopo l'accesso mostra in alto
 * il menu, l'indirizzo dell'utente e il pulsante Esci, e sotto la pagina scelta.
 * La navigazione è uno stato (pagina), senza librerie di routing.
 *
 * @returns {JSX.Element}
 */
export default function App() {
  // Connessione a MetaMask dopo l'accesso: { provider, signer, indirizzo, chainId }.
  const [connessione, setConnessione] = useState(null);
  // Oggetti Contract restituiti da creaContratti; null finché non sono pronti.
  const [contratti, setContratti] = useState(null);
  // true se l'indirizzo ha il ruolo DOCENTE su Gauntlet.
  const [docente, setDocente] = useState(false);
  const [errore, setErrore] = useState("");
  // Pagina attuale del menu; dopo l'accesso si parte da Sfide.
  const [pagina, setPagina] = useState("sfide");
  // true mentre, dopo una ricarica, si riprende la sessione salvata in sessionStorage.
  const [ripresa, setRipresa] = useState(() => leggiSessione() !== null);
  // In sviluppo StrictMode esegue gli effetti due volte: questo evita di
  // chiedere due volte gli account a MetaMask.
  const ripresaAvviata = useRef(false);

  /** Esce: cancella la sessione e torna ad Accedi. */
  function esciDalSito() {
    esci();
    setConnessione(null);
    setContratti(null);
    setDocente(false);
    setErrore("");
    setPagina("sfide");
    setRipresa(false);
  }

  /**
   * Entra nell'applicazione con una connessione sulla rete giusta: crea i
   * contratti e legge il ruolo. Un errore si mostra al posto del menu.
   */
  async function entra(nuovaConnessione) {
    setConnessione(nuovaConnessione);
    setContratti(null);
    setDocente(false);
    setErrore("");
    try {
      const nuoviContratti = await creaContratti(nuovaConnessione.signer);
      const { gauntlet } = nuoviContratti;
      // Il menu Docente è solo una comodità: la vera protezione è onlyRole(DOCENTE) sul contratto.
      setDocente(await gauntlet.hasRole(await gauntlet.DOCENTE(), nuovaConnessione.indirizzo));
      setContratti(nuoviContratti);
    } catch (e) {
      setErrore(e.shortMessage ?? e.message);
    }
  }

  // Dopo una ricarica (F5 o cambio di rete) il token è ancora in sessionStorage,
  // ma il signer di MetaMask si è perso: si riconnette da solo. MetaMask non apre
  // finestre se il sito è già collegato.
  useEffect(() => {
    if (ripresaAvviata.current) {
      return;
    }
    ripresaAvviata.current = true;

    const sessione = leggiSessione();
    if (sessione === null) {
      return;
    }

    async function riprendi() {
      try {
        const nuovaConnessione = await connetti();
        if (nuovaConnessione.indirizzo !== sessione.indirizzo) {
          // Il token appartiene a un altro account.
          esciDalSito();
        } else if (reteGiusta(nuovaConnessione.chainId)) {
          await entra(nuovaConnessione);
        } else {
          // Rete sbagliata: il layout mostra il messaggio di cambio rete.
          setConnessione(nuovaConnessione);
        }
      } catch {
        // MetaMask assente o richiesta rifiutata: si torna ad Accedi, dove
        // "Connetti MetaMask" mostra l'errore in chiaro.
        esciDalSito();
      } finally {
        setRipresa(false);
      }
    }
    riprendi();
  }, []);

  // Eventi di MetaMask, ascoltati per tutta la vita dell'applicazione.
  useEffect(() => {
    if (!window.ethereum) {
      return;
    }

    // Il token appartiene a un account preciso: se in MetaMask l'account
    // diventa un altro (o nessuno), si esce.
    function suCambioAccount(account) {
      const sessione = leggiSessione();
      const stessoAccount =
        sessione !== null && account.length > 0 && account[0].toLowerCase() === sessione.indirizzo.toLowerCase();
      if (!stessoAccount) {
        esciDalSito();
      }
    }

    // Con un'altra rete provider, signer e contratti non valgono più: si ricarica tutto.
    function suCambioRete() {
      window.location.reload();
    }

    window.ethereum.on("accountsChanged", suCambioAccount);
    window.ethereum.on("chainChanged", suCambioRete);
    return () => {
      window.ethereum.removeListener("accountsChanged", suCambioAccount);
      window.ethereum.removeListener("chainChanged", suCambioRete);
    };
  }, []);

  if (ripresa) {
    return (
      <main className="contenuto">
        <p>Ripresa della sessione…</p>
      </main>
    );
  }

  // Senza una sessione valida (mai fatta, scaduta o cancellata) si mostra solo Accedi.
  if (connessione === null || leggiSessione() === null) {
    return <Accedi onAccesso={entra} />;
  }

  // Docente compare nel menu solo per chi ha il ruolo DOCENTE.
  const vociMenu = PAGINE.filter((voce) => voce.nome !== "docente" || docente);
  const { Componente } = vociMenu.find((voce) => voce.nome === pagina) ?? PAGINE[0];

  let contenuto;
  if (!reteGiusta(connessione.chainId)) {
    contenuto = <AvvisoRete chainId={connessione.chainId} />;
  } else if (errore) {
    contenuto = <p className="errore">{errore}</p>;
  } else if (contratti === null) {
    contenuto = <p>Caricamento dei contratti…</p>;
  } else {
    contenuto = <Componente indirizzo={connessione.indirizzo} contratti={contratti} signer={connessione.signer} />;
  }

  return (
    <>
      <header className="intestazione">
        <h1>Gauntlet</h1>
        {/* Il menu compare solo quando i contratti sono pronti; al suo posto, sotto, l'eventuale errore. */}
        {contratti !== null && (
          <nav className="menu">
            {vociMenu.map((voce) => (
              <button
                key={voce.nome}
                className={voce.nome === pagina ? "attiva" : ""}
                onClick={() => setPagina(voce.nome)}
              >
                {voce.etichetta}
              </button>
            ))}
          </nav>
        )}
        <div className="utente">
          <span className="indirizzo">{connessione.indirizzo}</span>
          <button onClick={esciDalSito}>Esci</button>
        </div>
      </header>
      <main className="contenuto">{contenuto}</main>
    </>
  );
}
