import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Dices,
  FileSignature,
  Info,
  Loader2,
  PiggyBank,
  Puzzle,
  Vault,
  XCircle,
} from "lucide-react";
import { useState } from "react";

// Componenti grafici comuni a tutte le pagine. Solo presentazione: qui non si chiamano
// né i contratti né il backend. Dove c'è la prop icona si passa il componente di
// lucide-react, senza parentesi angolari: icona={Trophy}.

/** Icona di ogni livello, con chiave = slug di indirizzi.json. */
export const ICONE_LIVELLI = {
  caveau: Vault,
  lotteria: Dices,
  buono: FileSignature,
  salvadanaio: PiggyBank,
};

/** Vulnerabilità di ogni livello, con chiave = slug di indirizzi.json. */
export const VULNERABILITA_LIVELLI = {
  caveau: "Reentrancy",
  lotteria: "Casualità prevedibile",
  buono: "Riuso della firma",
  salvadanaio: "ETH forzato (selfdestruct)",
};

// Le classi sono scritte per intero: Tailwind le cerca nel testo dei file, quindi non
// troverebbe un nome composto come `bg-${tono}`.

/** Colori delle varianti di Pulsante. Sul gradiente il testo è scuro, per il contrasto con il ciano. */
const VARIANTI_PULSANTE = {
  primario: "bg-linear-to-r from-viola to-ciano text-fondo enabled:hover:brightness-110",
  secondario: "border border-bordo bg-superficie text-testo enabled:hover:border-viola",
  pericolo: "border border-errore/40 bg-errore/10 text-errore enabled:hover:bg-errore/20",
};

/** Colori dei toni di Etichetta. */
const TONI_ETICHETTA = {
  neutro: "border-bordo bg-fondo text-testo-tenue",
  successo: "border-successo/30 bg-successo/10 text-successo",
  errore: "border-errore/30 bg-errore/10 text-errore",
  attenzione: "border-attenzione/30 bg-attenzione/10 text-attenzione",
  info: "border-ciano/30 bg-ciano/10 text-ciano",
};

/** Icona e colori dei toni di Messaggio: il testo resta chiaro, il colore è su bordo, sfondo e icona. */
const TONI_MESSAGGIO = {
  info: { Icona: Info, riquadro: "border-ciano/30 bg-ciano/5", colore: "text-ciano" },
  successo: { Icona: CheckCircle2, riquadro: "border-successo/30 bg-successo/5", colore: "text-successo" },
  attenzione: { Icona: AlertTriangle, riquadro: "border-attenzione/30 bg-attenzione/5", colore: "text-attenzione" },
  errore: { Icona: XCircle, riquadro: "border-errore/40 bg-errore/10", colore: "text-errore" },
};

/**
 * Riquadro che raggruppa contenuti, con un bagliore viola al passaggio del mouse.
 *
 * @param {object} props
 * @param {import("react").ReactNode} [props.titolo] Titolo in alto.
 * @param {import("react").ElementType} [props.icona] Icona prima del titolo.
 * @param {import("react").ReactNode} [props.azioni] Pulsanti o etichette in alto a destra.
 * @param {import("react").ReactNode} props.children Contenuto.
 * @param {string} [props.className] Classi in più.
 * @returns {JSX.Element}
 */
export function Scheda({ titolo, icona: Icona, azioni, children, className = "" }) {
  return (
    <div
      className={`rounded-2xl border border-bordo bg-superficie p-5 shadow-lg shadow-black/20 transition hover:border-viola/50 hover:shadow-viola/15 ${className}`}
    >
      {(titolo || azioni) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            {Icona && <Icona className="size-5 shrink-0 text-viola" aria-hidden="true" />}
            {titolo}
          </h2>
          {azioni}
        </div>
      )}
      {children}
    </div>
  );
}

/**
 * Pulsante con le tre varianti del tema. Le altre props (onClick, type, disabled…)
 * passano al <button> così come sono.
 *
 * @param {object} props
 * @param {"primario" | "secondario" | "pericolo"} [props.variante] Aspetto.
 * @param {import("react").ElementType} [props.icona] Icona prima del testo.
 * @param {boolean} [props.caricamento] true: mostra l'icona che gira e disattiva il pulsante.
 * @param {boolean} [props.disabled] true: pulsante disattivato.
 * @param {string} [props.className] Classi in più.
 * @param {import("react").ReactNode} props.children Testo.
 * @returns {JSX.Element}
 */
export function Pulsante({
  variante = "primario",
  icona,
  caricamento = false,
  disabled = false,
  className = "",
  children,
  ...props
}) {
  const Icona = caricamento ? Loader2 : icona;
  return (
    <button
      {...props}
      disabled={disabled || caricamento}
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTI_PULSANTE[variante]} ${className}`}
    >
      {Icona && (
        <Icona className={`size-4 shrink-0 ${caricamento ? "motion-safe:animate-spin" : ""}`} aria-hidden="true" />
      )}
      {children}
    </button>
  );
}

/**
 * Piccola "pillola" colorata per uno stato (Risolto, Da consegnare, In pausa…).
 *
 * @param {object} props
 * @param {"neutro" | "successo" | "errore" | "attenzione" | "info"} [props.tono] Colore.
 * @param {import("react").ReactNode} props.children Testo.
 * @returns {JSX.Element}
 */
export function Etichetta({ tono = "neutro", children }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${TONI_ETICHETTA[tono]}`}
    >
      {children}
    </span>
  );
}

/**
 * Indirizzo (o hash) in carattere a larghezza fissa, con un pulsante che lo copia
 * tutto intero negli appunti.
 *
 * @param {object} props
 * @param {string} props.valore Indirizzo o hash completo, con 0x.
 * @param {boolean} [props.completo] true: mostra tutte le cifre; false: 0x1234…abcd, con il valore intero nel title.
 * @returns {JSX.Element}
 */
export function Indirizzo({ valore, completo = false }) {
  const [copiato, setCopiato] = useState(false);

  async function copia() {
    try {
      await navigator.clipboard.writeText(valore);
      setCopiato(true);
      setTimeout(() => setCopiato(false), 2000);
    } catch {
      // Il browser ha negato gli appunti: la spunta non compare e il valore resta nel title.
    }
  }

  return (
    <span className="inline-flex max-w-full items-center gap-1.5 font-mono text-sm">
      <span title={valore} className={completo ? "break-all" : ""}>
        {completo ? valore : `${valore.slice(0, 6)}…${valore.slice(-4)}`}
      </span>
      <button
        type="button"
        onClick={copia}
        title={copiato ? "Copiato" : "Copia"}
        aria-label={copiato ? "Copiato" : "Copia"}
        className="shrink-0 rounded p-1 text-testo-tenue transition hover:text-ciano"
      >
        {copiato ? <Check className="size-4 text-successo" /> : <Copy className="size-4" />}
      </button>
    </span>
  );
}

/**
 * Titolo in cima a una pagina.
 *
 * @param {object} props
 * @param {string} props.titolo Titolo.
 * @param {import("react").ReactNode} [props.sottotitolo] Spiegazione breve sotto il titolo.
 * @param {import("react").ElementType} [props.icona] Icona accanto al titolo.
 * @returns {JSX.Element}
 */
export function TitoloPagina({ titolo, sottotitolo, icona: Icona }) {
  return (
    <div className="mb-6 flex items-start gap-4">
      {Icona && (
        <span className="rounded-xl border border-viola/30 bg-viola/15 p-2.5 text-ciano">
          <Icona className="size-6" aria-hidden="true" />
        </span>
      )}
      <div>
        <h1 className="text-2xl font-bold">{titolo}</h1>
        {sottotitolo && <p className="mt-1 max-w-3xl text-sm text-testo-tenue">{sottotitolo}</p>}
      </div>
    </div>
  );
}

/**
 * Riquadro con un numero in evidenza.
 *
 * @param {object} props
 * @param {string} props.etichetta Che cosa conta il numero.
 * @param {import("react").ReactNode} props.valore Numero o testo breve.
 * @param {import("react").ElementType} [props.icona] Icona in alto a destra.
 * @param {string} [props.nota] Precisazione sotto il numero.
 * @returns {JSX.Element}
 */
export function Statistica({ etichetta, valore, icona: Icona, nota }) {
  return (
    <Scheda>
      <div className="flex items-center justify-between gap-2 text-sm text-testo-tenue">
        {etichetta}
        {Icona && <Icona className="size-5 shrink-0 text-ciano" aria-hidden="true" />}
      </div>
      <p className="mt-2 font-titolo text-2xl font-bold">{valore}</p>
      {nota && <p className="mt-1 text-xs text-testo-tenue">{nota}</p>}
    </Scheda>
  );
}

/**
 * Riquadro con un'informazione, un avviso, un esito o un errore.
 *
 * @param {object} props
 * @param {"info" | "successo" | "attenzione" | "errore"} [props.tono] Colore e icona.
 * @param {import("react").ElementType} [props.icona] Icona al posto di quella del tono.
 * @param {import("react").ReactNode} props.children Contenuto.
 * @returns {JSX.Element}
 */
export function Messaggio({ tono = "info", icona, children }) {
  const { Icona: IconaTono, riquadro, colore } = TONI_MESSAGGIO[tono];
  const Icona = icona ?? IconaTono;
  return (
    // role="alert": i lettori di schermo leggono subito gli errori.
    <div
      role={tono === "errore" ? "alert" : undefined}
      className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${riquadro}`}
    >
      <Icona className={`mt-0.5 size-4 shrink-0 ${colore}`} aria-hidden="true" />
      <div className="min-w-0 flex-1 wrap-break-word">{children}</div>
    </div>
  );
}

/**
 * Icona di un livello dentro un quadrato colorato.
 *
 * @param {object} props
 * @param {string | undefined} props.slug Slug del livello; se è sconosciuto si usa l'icona Puzzle.
 * @returns {JSX.Element}
 */
export function IconaLivello({ slug }) {
  const Icona = ICONE_LIVELLI[slug] ?? Puzzle;
  return (
    <span className="inline-flex shrink-0 rounded-xl border border-viola/30 bg-viola/15 p-2.5 text-ciano">
      <Icona className="size-5" aria-hidden="true" />
    </span>
  );
}
