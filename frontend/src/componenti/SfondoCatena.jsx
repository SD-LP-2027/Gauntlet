import { motion, useReducedMotion } from "motion/react";

// La scena è disegnata in un quadrato di 600 x 600 unità, con il logo al centro.
const CENTRO = 300;
const RAGGIO = 240;

/** Gli 8 blocchi della catena, disposti in cerchio a partire dall'alto. */
const BLOCCHI = [0, 1, 2, 3, 4, 5, 6, 7].map((numero) => {
  const angolo = (numero * Math.PI) / 4 - Math.PI / 2;
  return { numero, x: CENTRO + RAGGIO * Math.cos(angolo), y: CENTRO + RAGGIO * Math.sin(angolo) };
});

/** Blocchi collegati allo scudo: uno sì e uno no. */
const BLOCCHI_DIAGONALI = BLOCCHI.filter(({ numero }) => numero % 2 === 1);

/** Punto in cui si trova lo scudo del logo. */
const SCUDO = { x: 350, y: 280 };

/** Linea chiusa che passa per tutti i blocchi. */
const ANELLO = `M ${BLOCCHI.map(({ x, y }) => `${x} ${y}`).join(" L ")} Z`;

/** Un blocco: contorno esagonale e tre spigoli interni, che lo fanno sembrare un cubo come nel logo. */
const ESAGONO = "0,-30 26,-15 26,15 0,30 -26,15 -26,-15";
const SPIGOLI = "M 0 0 V 30 M 0 0 L 26 -15 M 0 0 L -26 -15";

/** Secondi per un giro della catena; nelle altre fasi gli impulsi non girano. */
const DURATA_GIRO = { riposo: 28, attesa: 8, connesso: 20 };

/**
 * Griglia tenue e due aloni fermi, da mettere dietro a tutta la pagina.
 *
 * @returns {JSX.Element}
 */
export function GrigliaSfondo() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0"
      style={{
        backgroundImage:
          "radial-gradient(45rem 35rem at 25% 40%, rgb(139 92 246 / 0.2), transparent), radial-gradient(40rem 30rem at 90% 80%, rgb(34 211 238 / 0.1), transparent), linear-gradient(rgb(42 31 74 / 0.35) 1px, transparent 1px), linear-gradient(90deg, rgb(42 31 74 / 0.35) 1px, transparent 1px)",
        backgroundSize: "auto, auto, 3rem 3rem, 3rem 3rem",
      }}
    />
  );
}

/**
 * Impulso luminoso: un punto con il suo alone, che si sposta lungo i punti dati.
 *
 * @param {object} props
 * @param {{ x: number, y: number }[]} props.punti Punti da percorrere, dal primo all'ultimo.
 * @param {string} props.colore Classe di riempimento.
 * @param {object} props.transizione Durata, ritardo e ritmo per motion.
 * @param {boolean} [props.sfuma] true: compare alla partenza e scompare all'arrivo.
 * @returns {JSX.Element}
 */
function Impulso({ punti, colore, transizione, sfuma = false }) {
  return (
    <motion.g
      className={colore}
      initial={{ x: punti[0].x, y: punti[0].y, opacity: sfuma ? 0 : 1 }}
      animate={{
        x: punti.map(({ x }) => x),
        y: punti.map(({ y }) => y),
        opacity: sfuma ? [0, 1, 1, 0] : 1,
      }}
      transition={{ ...transizione, repeat: Infinity }}
    >
      <circle r="11" opacity="0.25" />
      <circle r="4.5" />
    </motion.g>
  );
}

/**
 * Impulsi della fase attuale: girano lungo la catena, oppure durante la firma vanno
 * dai blocchi verso lo scudo.
 *
 * @param {{ fase: string }} props
 * @returns {JSX.Element[] | null}
 */
function Impulsi({ fase }) {
  if (fase === "riuscito") {
    return null;
  }
  return BLOCCHI_DIAGONALI.map((blocco, indice) => {
    const colore = indice % 2 === 0 ? "fill-ciano" : "fill-viola";
    // La fase nella key fa ripartire l'animazione quando la fase cambia.
    const chiave = `${fase}-${blocco.numero}`;
    if (fase === "firma") {
      return (
        <Impulso
          key={chiave}
          punti={[blocco, SCUDO]}
          colore={colore}
          transizione={{ duration: 1.1, delay: indice * 0.25, ease: "easeIn" }}
          sfuma
        />
      );
    }
    // Giro completo: dal blocco di partenza fino a tornare allo stesso blocco.
    const giro = [...BLOCCHI.slice(blocco.numero), ...BLOCCHI.slice(0, blocco.numero), blocco];
    return (
      <Impulso
        key={chiave}
        punti={giro}
        colore={colore}
        transizione={{ duration: DURATA_GIRO[fase], ease: "linear" }}
      />
    );
  });
}

/**
 * Scena animata di Accedi: il logo al centro di una catena di blocchi. Solo decorativa:
 * non sa nulla di MetaMask, segue la fase che le passa la pagina. Si animano solo
 * posizione, opacità e tratto delle linee, così resta fluida anche su computer lenti.
 * Con il movimento ridotto la scena è ferma, ma i blocchi si accendono lo stesso.
 *
 * @param {object} props
 * @param {"riposo" | "attesa" | "connesso" | "firma" | "riuscito"} props.fase Punto dell'accesso.
 * @param {boolean} props.errore Quando diventa true fa un breve lampo rosso.
 * @returns {JSX.Element}
 */
export default function SfondoCatena({ fase, errore }) {
  const fermo = useReducedMotion();
  const riuscito = fase === "riuscito";
  // Quanti blocchi sono accesi: i primi 3 quando l'account è connesso, tutti alla fine.
  const accesi = { connesso: 3, firma: 3, riuscito: 8 }[fase] ?? 0;
  const luceScudo = { firma: 0.4, riuscito: 1 }[fase] ?? 0;

  return (
    <div aria-hidden="true" className="relative mx-auto aspect-square w-full max-w-72 sm:max-w-96 lg:max-w-lg">
      {/* Alone dietro il logo: pulsa piano, si ferma alla fine. */}
      <motion.div
        className="absolute inset-[15%] rounded-full"
        style={{ background: "radial-gradient(closest-side, rgb(139 92 246 / 0.55), transparent)" }}
        initial={{ opacity: 0.6 }}
        animate={fermo || riuscito ? { opacity: 1, scale: 1 } : { opacity: [0.6, 1, 0.6], scale: [0.95, 1.08, 0.95] }}
        transition={fermo || riuscito ? { duration: 0.3 } : { duration: 5, ease: "easeInOut", repeat: Infinity }}
      />

      {/* Collegamenti e blocchi. */}
      <svg viewBox="0 0 600 600" className="absolute inset-0 size-full" fill="none">
        <path d={ANELLO} className="stroke-viola/40" strokeWidth="2" />
        {BLOCCHI_DIAGONALI.map(({ numero, x, y }) => (
          <line key={numero} x1={x} y1={y} x2={SCUDO.x} y2={SCUDO.y} className="stroke-viola/25" strokeWidth="2" />
        ))}
        {/* Ad accesso riuscito la linea ciano percorre tutta la catena e la chiude. */}
        <motion.path
          d={ANELLO}
          className="stroke-ciano"
          strokeWidth="4"
          initial={false}
          animate={{ pathLength: riuscito ? 1 : 0, opacity: riuscito ? 1 : 0 }}
          transition={{ duration: fermo ? 0 : 0.45 }}
        />
        {BLOCCHI.map(({ numero, x, y }) => (
          <g key={numero} transform={`translate(${x} ${y})`} strokeWidth="2" strokeLinejoin="round">
            <polygon points={ESAGONO} className="fill-superficie stroke-viola/70" />
            <path d={SPIGOLI} className="stroke-viola/70" />
            {/* Lo stesso blocco acceso, sopra quello spento: si anima solo l'opacità. */}
            <motion.g
              className="stroke-ciano"
              initial={false}
              animate={{ opacity: numero < accesi ? 1 : 0 }}
              transition={{ duration: 0.2, delay: fermo ? 0 : numero * 0.05 }}
            >
              <polygon points={ESAGONO} className="fill-ciano/25" />
              <path d={SPIGOLI} />
            </motion.g>
          </g>
        ))}
      </svg>

      {/* Anello che gira attorno al logo mentre si aspetta MetaMask. */}
      {fase === "attesa" && (
        <motion.div
          className="absolute inset-[22%] rounded-full border-3 border-viola/20 border-t-ciano"
          animate={fermo ? undefined : { rotate: 360 }}
          transition={{ duration: 1.5, ease: "linear", repeat: Infinity }}
        />
      )}

      <img src="/logo.png" alt="" className="absolute inset-[26%] size-[48%]" />

      {/* Sopra il logo: luce dello scudo e impulsi. */}
      <svg viewBox="0 0 600 600" className="absolute inset-0 size-full">
        <defs>
          <radialGradient id="luce-scudo">
            <stop offset="0" stopColor="var(--color-ciano)" stopOpacity="0.8" />
            <stop offset="1" stopColor="var(--color-ciano)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <motion.circle
          cx={SCUDO.x}
          cy={SCUDO.y}
          r="85"
          fill="url(#luce-scudo)"
          initial={false}
          animate={{ opacity: luceScudo }}
          transition={{ duration: 0.4 }}
        />
        {!fermo && <Impulsi fase={fase} />}
      </svg>

      {/* Lampo rosso: compare quando compare l'errore e si spegne da solo. */}
      {errore && !fermo && (
        <motion.div
          className="absolute inset-0 rounded-full"
          style={{ background: "radial-gradient(closest-side, rgb(251 113 133 / 0.7), transparent)" }}
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 1, 0] }}
          transition={{ duration: 0.7 }}
        />
      )}
    </div>
  );
}
