import { Crosshair, GraduationCap, LayoutDashboard, LogOut, Menu, Swords, Trophy, User, X } from "lucide-react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Indirizzo, Messaggio, Pulsante } from "./componenti/ui.jsx";
import Accedi, { AvvisoRete } from "./pagine/Accedi.jsx";
import Classifica from "./pagine/Classifica.jsx";
import Docente from "./pagine/Docente.jsx";
import Panoramica from "./pagine/Panoramica.jsx";
import Profilo from "./pagine/Profilo.jsx";
import Sfide from "./pagine/Sfide.jsx";
import Taglia from "./pagine/Taglia.jsx";
import { esci, leggiSessione } from "./servizi/api.js";
import { creaContratti } from "./servizi/contratti.js";
import { connetti, reteGiusta } from "./servizi/wallet.js";

/** Voci del menu, nell'ordine: nome della pagina, testo del pulsante, icona e componente da mostrare. */
const PAGINE = [
  { nome: "panoramica", etichetta: "Panoramica", Icona: LayoutDashboard, Componente: Panoramica },
  { nome: "sfide", etichetta: "Sfide", Icona: Swords, Componente: Sfide },
  { nome: "profilo", etichetta: "Profilo", Icona: User, Componente: Profilo },
  { nome: "taglia", etichetta: "Taglia", Icona: Crosshair, Componente: Taglia },
  { nome: "classifica", etichetta: "Classifica", Icona: Trophy, Componente: Classifica },
  { nome: "docente", etichetta: "Docente", Icona: GraduationCap, Componente: Docente },
];

/**
 * Componente principale: tiene lo stato dell'applicazione e disegna il layout.
 * Senza una sessione valida mostra solo Accedi; dopo l'accesso mostra la pagina
 * scelta e il menu, con l'indirizzo dell'utente e il pulsante Esci: a sinistra
 * sugli schermi larghi, in alto (da aprire con un pulsante) su quelli stretti.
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
  // Pagina attuale del menu; dopo l'accesso si parte da Panoramica.
  const [pagina, setPagina] = useState("panoramica");
  // Solo su schermi stretti: true se le voci del menu sono aperte.
  const [menuAperto, setMenuAperto] = useState(false);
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
    setPagina("panoramica");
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
      <main className="grid min-h-screen place-items-center p-4">
        <p className="text-testo-tenue">Ripresa della sessione…</p>
      </main>
    );
  }

  /** Disegna il menu e la pagina scelta. */
  function mostraApplicazione() {
    // Docente compare nel menu solo per chi ha il ruolo DOCENTE.
    const vociMenu = PAGINE.filter((voce) => voce.nome !== "docente" || docente);
    const { Componente } = vociMenu.find((voce) => voce.nome === pagina) ?? PAGINE[0];

    let contenuto;
    if (!reteGiusta(connessione.chainId)) {
      contenuto = <AvvisoRete chainId={connessione.chainId} />;
    } else if (errore) {
      contenuto = <Messaggio tono="errore">{errore}</Messaggio>;
    } else if (contratti === null) {
      contenuto = <p className="text-testo-tenue">Caricamento dei contratti…</p>;
    } else {
      contenuto = <Componente indirizzo={connessione.indirizzo} contratti={contratti} signer={connessione.signer} />;
    }

    return (
      <>
        {/* Un solo menu per tutti gli schermi: barra in alto, che da lg in su diventa una colonna a sinistra. */}
        <header className="sticky top-0 z-10 border-b border-bordo bg-superficie lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:w-64 lg:flex-col lg:overflow-y-auto lg:border-r lg:border-b-0">
          <div className="flex items-center gap-3 px-4 py-3 lg:py-5">
            <img src="/logo-menu.png" alt="" className="size-14" />
            <div className="flex-1">
              <p className="font-titolo text-lg font-bold tracking-wide">GAUNTLET</p>
              <p className="text-xs text-testo-tenue">Learn · Hack · Defend</p>
            </div>
            <button
              onClick={() => setMenuAperto(!menuAperto)}
              aria-expanded={menuAperto}
              aria-label={menuAperto ? "Chiudi il menu" : "Apri il menu"}
              className="rounded-lg border border-bordo p-2 lg:hidden"
            >
              {menuAperto ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>

          <div className={`${menuAperto ? "flex" : "hidden"} flex-col gap-4 px-3 pb-4 lg:flex lg:flex-1`}>
            {/* Il menu compare solo quando i contratti sono pronti; al suo posto, nella pagina, l'eventuale errore. */}
            {contratti !== null && (
              <nav className="flex flex-col gap-1">
                {vociMenu.map(({ nome, etichetta, Icona }) => (
                  <button
                    key={nome}
                    aria-current={nome === pagina ? "page" : undefined}
                    className={`flex items-center gap-3 rounded-r-lg border-l-4 px-3 py-2.5 text-left text-sm font-medium transition ${
                      nome === pagina
                        ? "border-ciano bg-viola/20 text-testo"
                        : "border-transparent text-testo-tenue hover:bg-viola/10 hover:text-testo"
                    }`}
                    onClick={() => {
                      setPagina(nome);
                      setMenuAperto(false);
                    }}
                  >
                    <Icona className="size-5 shrink-0" aria-hidden="true" />
                    {etichetta}
                  </button>
                ))}
              </nav>
            )}
            <div className="flex items-center justify-between gap-2 border-t border-bordo px-1 pt-4 lg:mt-auto">
              <Indirizzo valore={connessione.indirizzo} />
              <Pulsante
                variante="secondario"
                icona={LogOut}
                onClick={() => {
                  setMenuAperto(false);
                  esciDalSito();
                }}
              >
                Esci
              </Pulsante>
            </div>
          </div>
        </header>

        <main className="lg:pl-64">
          <div className="mx-auto max-w-6xl px-4 py-8 lg:px-10">
            {/* mode="wait": la pagina nuova entra quando la vecchia è uscita, poi si riparte dall'alto. */}
            <AnimatePresence mode="wait" onExitComplete={() => window.scrollTo(0, 0)}>
              <motion.div
                key={pagina}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
              >
                {contenuto}
              </motion.div>
            </AnimatePresence>
          </div>
        </main>
      </>
    );
  }

  // Senza una sessione valida (mai fatta, scaduta o cancellata) si mostra solo Accedi.
  const accessoFatto = connessione !== null && leggiSessione() !== null;

  return (
    // reducedMotion="user": chi ha chiesto al sistema meno movimento non vede gli spostamenti.
    <MotionConfig reducedMotion="user">
      {accessoFatto && mostraApplicazione()}
      {/* Ad accesso riuscito Accedi resta sopra il resto per la sua animazione di uscita, mentre App carica già i contratti. */}
      <AnimatePresence>{!accessoFatto && <Accedi key="accedi" onAccesso={entra} />}</AnimatePresence>
    </MotionConfig>
  );
}
