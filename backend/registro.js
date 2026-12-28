import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import express from "express";
import { getAddress } from "ethers";

/** Matricola valida: esattamente 10 cifre. */
const FORMATO_MATRICOLA = /^\d{10}$/;

/**
 * Crea le rotte del registro delle matricole (abbinamento indirizzo → matricola).
 * L'abbinamento è il dato personale più delicato del sistema: rende identificabile
 * l'indirizzo, che da solo è un dato pseudonimo. Per il GDPR resta fuori catena (L10),
 * in un file JSON ignorato da git, e non viene mai scritto nei log.
 *
 * @param {object} opzioni
 * @param {string} opzioni.fileRegistro Percorso del file JSON { "<indirizzo checksum>": "<matricola>" }.
 * @param {string} [opzioni.docente] Indirizzo del docente (DOCENTE_ADDRESS); se manca nessuno legge l'elenco.
 * @param {Function} opzioni.richiediLogin Middleware che autentica la richiesta e imposta req.indirizzo.
 * @returns {import("express").Router} Router con le quattro rotte del registro.
 */
export function creaRegistro({ fileRegistro, docente, richiediLogin }) {
  const router = express.Router();
  const indirizzoDocente = docente ? getAddress(docente) : null;

  /**
   * Legge il registro dal file; se il file non esiste il registro è vuoto.
   * @returns {Promise<Record<string, string>>}
   */
  async function leggiRegistro() {
    try {
      return JSON.parse(await readFile(fileRegistro, "utf8"));
    } catch (errore) {
      if (errore.code === "ENOENT") {
        return {};
      }
      throw errore;
    }
  }

  /**
   * Scrive il registro nel file, creando prima la cartella se non c'è.
   * @param {Record<string, string>} registro
   */
  async function scriviRegistro(registro) {
    await mkdir(dirname(fileRegistro), { recursive: true });
    await writeFile(fileRegistro, JSON.stringify(registro, null, 2));
  }

  /**
   * POST /api/registro { matricola } (autenticato)
   * Salva o sostituisce la matricola dell'indirizzo autenticato.
   *
   * Risposte: 200 { indirizzo, matricola } · 400 matricola non valida · 401.
   */
  router.post("/api/registro", richiediLogin, async (req, res) => {
    const matricola = req.body?.matricola;
    if (typeof matricola !== "string" || !FORMATO_MATRICOLA.test(matricola)) {
      return res.status(400).json({ errore: "Matricola non valida: servono esattamente 10 cifre." });
    }
    const registro = await leggiRegistro();
    registro[req.indirizzo] = matricola;
    await scriviRegistro(registro);
    res.json({ indirizzo: req.indirizzo, matricola });
  });

  /**
   * GET /api/registro/me (autenticato)
   * Restituisce la matricola dell'indirizzo autenticato.
   *
   * Risposte: 200 { indirizzo, matricola } · 404 nessuna matricola · 401.
   */
  router.get("/api/registro/me", richiediLogin, async (req, res) => {
    const registro = await leggiRegistro();
    if (!Object.hasOwn(registro, req.indirizzo)) {
      return res.status(404).json({ errore: "Nessuna matricola registrata per questo indirizzo." });
    }
    res.json({ indirizzo: req.indirizzo, matricola: registro[req.indirizzo] });
  });

  /**
   * DELETE /api/registro/me (autenticato)
   * Diritto alla cancellazione: toglie la riga dell'indirizzo autenticato.
   *
   * Risposte: 204 (anche se la riga non c'era) · 401.
   */
  router.delete("/api/registro/me", richiediLogin, async (req, res) => {
    const registro = await leggiRegistro();
    delete registro[req.indirizzo];
    await scriviRegistro(registro);
    res.status(204).end();
  });

  /**
   * GET /api/registro (autenticato, solo docente)
   * Restituisce l'elenco completo del registro.
   *
   * Risposte: 200 [{ indirizzo, matricola }] · 401 · 403 se non è il docente.
   */
  router.get("/api/registro", richiediLogin, async (req, res) => {
    if (indirizzoDocente === null || req.indirizzo !== indirizzoDocente) {
      return res.status(403).json({ errore: "Solo il docente può leggere il registro completo." });
    }
    const registro = await leggiRegistro();
    const elenco = Object.entries(registro).map(([indirizzo, matricola]) => ({ indirizzo, matricola }));
    res.json(elenco);
  });

  return router;
}
