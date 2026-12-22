import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";
import { creaAuth } from "./auth.js";
import { creaRegistro } from "./registro.js";

/** Percorso predefinito del registro: backend/data/registro.json (ignorato da git). */
const FILE_REGISTRO_PREDEFINITO = fileURLToPath(new URL("./data/registro.json", import.meta.url));

/**
 * Costruisce l'app Express del backend senza avviarla (così i test la usano
 * con supertest senza aprire una porta).
 *
 * @param {object} opzioni
 * @param {string} opzioni.origine Origine del frontend ammessa da CORS e scritta come URI nel messaggio.
 * @param {string} [opzioni.docente] Indirizzo del docente, l'unico che legge l'elenco completo.
 * @param {string} [opzioni.fileRegistro] Percorso del file JSON del registro (predefinito backend/data/registro.json).
 * @param {() => number} [opzioni.ora] Funzione che restituisce i millisecondi correnti (i test la sostituiscono).
 * @returns {import("express").Express} L'app configurata.
 */
export function creaApp({ origine, docente, fileRegistro = FILE_REGISTRO_PREDEFINITO, ora = () => Date.now() }) {
  const app = express();
  app.use(cors({ origin: origine }));
  app.use(express.json());

  const auth = creaAuth({ origine, ora });
  app.get("/api/auth/sfida", auth.sfida);
  app.post("/api/auth/verifica", auth.verifica);

  app.use(creaRegistro({ fileRegistro, docente, richiediLogin: auth.richiediLogin }));

  return app;
}

// Avvio del server solo quando il file è lanciato direttamente (npm start),
// non quando lo importano i test.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const fileEnv = fileURLToPath(new URL("./.env", import.meta.url));
  if (existsSync(fileEnv)) {
    process.loadEnvFile(fileEnv);
  }

  const porta = Number(process.env.PORTA);
  const app = creaApp({
    origine: process.env.ORIGINE_FRONTEND,
    docente: process.env.DOCENTE_ADDRESS,
  });

  app.listen(porta, () => {
    console.log(`Backend in ascolto su http://localhost:${porta}`);
  });
}
