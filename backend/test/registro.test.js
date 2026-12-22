import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import request from "supertest";
import { Wallet } from "ethers";
import { creaApp } from "../server.js";

const ORIGINE = "http://localhost:5173";
const UN_ORA = 60 * 60 * 1000;

/**
 * Prepara il percorso di un registro temporaneo (in os.tmpdir, mai in backend/data),
 * dentro una sottocartella "data" che non esiste ancora: così si prova anche
 * la creazione della cartella. Tutto viene cancellato alla fine del test.
 * @returns {Promise<string>}
 */
async function registroTemporaneo(t) {
  const cartella = await mkdtemp(join(tmpdir(), "gauntlet-registro-"));
  t.after(() => rm(cartella, { recursive: true, force: true }));
  return join(cartella, "data", "registro.json");
}

/** Legge il file JSON del registro così com'è sul disco. */
async function leggiFile(fileRegistro) {
  return JSON.parse(await readFile(fileRegistro, "utf8"));
}

/**
 * Fa il login completo (sfida, firma, verifica) e restituisce il token.
 * @returns {Promise<string>}
 */
async function accedi(app, wallet) {
  const sfida = await request(app).get("/api/auth/sfida").query({ indirizzo: wallet.address });
  const firma = await wallet.signMessage(sfida.body.messaggio);
  const verifica = await request(app).post("/api/auth/verifica").send({ indirizzo: wallet.address, firma });
  assert.equal(verifica.status, 200);
  return verifica.body.token;
}

describe("Registro delle matricole", () => {
  test("tutti gli endpoint del registro senza token o con token inesistente: 401", async (t) => {
    let adesso = Date.parse("2027-01-05T10:00:00.000Z");
    const fileRegistro = await registroTemporaneo(t);
    const app = creaApp({ origine: ORIGINE, fileRegistro, ora: () => adesso });

    const richieste = [
      () => request(app).post("/api/registro").send({ matricola: "1234567890" }),
      () => request(app).get("/api/registro/me"),
      () => request(app).delete("/api/registro/me"),
      () => request(app).get("/api/registro"),
    ];
    for (const richiesta of richieste) {
      const senzaToken = await richiesta();
      assert.equal(senzaToken.status, 401);

      const tokenInventato = await richiesta().set("Authorization", `Bearer ${"ab".repeat(32)}`);
      assert.equal(tokenInventato.status, 401);
    }
  });

  test("token scaduto (1 ora + 1 ms): 401", async (t) => {
    let adesso = Date.parse("2027-01-05T10:00:00.000Z");
    const fileRegistro = await registroTemporaneo(t);
    const app = creaApp({ origine: ORIGINE, fileRegistro, ora: () => adesso });
    const studente = Wallet.createRandom();
    const token = await accedi(app, studente);

    adesso += UN_ORA + 1;
    const risposta = await request(app).get("/api/registro/me").set("Authorization", `Bearer ${token}`);

    assert.equal(risposta.status, 401);
  });

  test("matricola non valida (9 cifre, lettere, numero, mancante): 400", async (t) => {
    let adesso = Date.parse("2027-01-05T10:00:00.000Z");
    const fileRegistro = await registroTemporaneo(t);
    const app = creaApp({ origine: ORIGINE, fileRegistro, ora: () => adesso });
    const studente = Wallet.createRandom();
    const token = await accedi(app, studente);

    const corpi = [{ matricola: "123456789" }, { matricola: "12345abcde" }, { matricola: 1234567890 }, {}];
    for (const corpo of corpi) {
      const risposta = await request(app)
        .post("/api/registro")
        .set("Authorization", `Bearer ${token}`)
        .send(corpo);
      assert.equal(risposta.status, 400, `corpo: ${JSON.stringify(corpo)}`);
    }
  });

  test("salvataggio, lettura con /me e sostituzione della matricola", async (t) => {
    let adesso = Date.parse("2027-01-05T10:00:00.000Z");
    const fileRegistro = await registroTemporaneo(t);
    const app = creaApp({ origine: ORIGINE, fileRegistro, ora: () => adesso });
    const studente = Wallet.createRandom();
    const token = await accedi(app, studente);

    const salvataggio = await request(app)
      .post("/api/registro")
      .set("Authorization", `Bearer ${token}`)
      .send({ matricola: "1234567890" });
    assert.equal(salvataggio.status, 200);
    assert.deepEqual(salvataggio.body, { indirizzo: studente.address, matricola: "1234567890" });
    assert.deepEqual(await leggiFile(fileRegistro), { [studente.address]: "1234567890" });

    const lettura = await request(app).get("/api/registro/me").set("Authorization", `Bearer ${token}`);
    assert.equal(lettura.status, 200);
    assert.deepEqual(lettura.body, { indirizzo: studente.address, matricola: "1234567890" });

    await request(app)
      .post("/api/registro")
      .set("Authorization", `Bearer ${token}`)
      .send({ matricola: "0987654321" });
    const dopo = await request(app).get("/api/registro/me").set("Authorization", `Bearer ${token}`);
    assert.equal(dopo.body.matricola, "0987654321");
  });

  test("/me senza matricola registrata: 404", async (t) => {
    let adesso = Date.parse("2027-01-05T10:00:00.000Z");
    const fileRegistro = await registroTemporaneo(t);
    const app = creaApp({ origine: ORIGINE, fileRegistro, ora: () => adesso });
    const studente = Wallet.createRandom();
    const token = await accedi(app, studente);

    const risposta = await request(app).get("/api/registro/me").set("Authorization", `Bearer ${token}`);

    assert.equal(risposta.status, 404);
  });

  test("DELETE /me: 204, poi /me dà 404 e la riga non è più nel file", async (t) => {
    let adesso = Date.parse("2027-01-05T10:00:00.000Z");
    const fileRegistro = await registroTemporaneo(t);
    const app = creaApp({ origine: ORIGINE, fileRegistro, ora: () => adesso });
    const studente = Wallet.createRandom();
    const token = await accedi(app, studente);

    await request(app)
      .post("/api/registro")
      .set("Authorization", `Bearer ${token}`)
      .send({ matricola: "1234567890" });
    assert.deepEqual(await leggiFile(fileRegistro), { [studente.address]: "1234567890" });

    const cancellazione = await request(app).delete("/api/registro/me").set("Authorization", `Bearer ${token}`);
    assert.equal(cancellazione.status, 204);

    const lettura = await request(app).get("/api/registro/me").set("Authorization", `Bearer ${token}`);
    assert.equal(lettura.status, 404);
    assert.deepEqual(await leggiFile(fileRegistro), {});

    // Cancellare di nuovo, quando la riga non c'è più, risponde comunque 204.
    const ancora = await request(app).delete("/api/registro/me").set("Authorization", `Bearer ${token}`);
    assert.equal(ancora.status, 204);
  });

  test("GET /api/registro da chi non è docente (o senza docente configurato): 403", async (t) => {
    let adesso = Date.parse("2027-01-05T10:00:00.000Z");
    const fileRegistro = await registroTemporaneo(t);
    const docente = Wallet.createRandom();
    const studente = Wallet.createRandom();

    const app = creaApp({ origine: ORIGINE, docente: docente.address, fileRegistro, ora: () => adesso });
    const token = await accedi(app, studente);
    const risposta = await request(app).get("/api/registro").set("Authorization", `Bearer ${token}`);
    assert.equal(risposta.status, 403);

    const appSenzaDocente = creaApp({ origine: ORIGINE, fileRegistro, ora: () => adesso });
    const tokenDocente = await accedi(appSenzaDocente, docente);
    const senzaDocente = await request(appSenzaDocente)
      .get("/api/registro")
      .set("Authorization", `Bearer ${tokenDocente}`);
    assert.equal(senzaDocente.status, 403);
  });

  test("GET /api/registro dal docente: elenco completo", async (t) => {
    let adesso = Date.parse("2027-01-05T10:00:00.000Z");
    const fileRegistro = await registroTemporaneo(t);
    const docente = Wallet.createRandom();
    const alice = Wallet.createRandom();
    const bob = Wallet.createRandom();
    const app = creaApp({ origine: ORIGINE, docente: docente.address, fileRegistro, ora: () => adesso });

    const tokenAlice = await accedi(app, alice);
    await request(app)
      .post("/api/registro")
      .set("Authorization", `Bearer ${tokenAlice}`)
      .send({ matricola: "1111111111" });
    const tokenBob = await accedi(app, bob);
    await request(app)
      .post("/api/registro")
      .set("Authorization", `Bearer ${tokenBob}`)
      .send({ matricola: "2222222222" });

    const tokenDocente = await accedi(app, docente);
    const risposta = await request(app).get("/api/registro").set("Authorization", `Bearer ${tokenDocente}`);

    assert.equal(risposta.status, 200);
    assert.deepEqual(risposta.body, [
      { indirizzo: alice.address, matricola: "1111111111" },
      { indirizzo: bob.address, matricola: "2222222222" },
    ]);
  });

  test("file del registro rovinato: 500 con messaggio generico e niente console.error", async (t) => {
    let adesso = Date.parse("2027-01-05T10:00:00.000Z");
    const fileRegistro = await registroTemporaneo(t);
    await mkdir(dirname(fileRegistro), { recursive: true });
    await writeFile(fileRegistro, '{"0xRovinato": "1234567890"');
    const app = creaApp({ origine: ORIGINE, fileRegistro, ora: () => adesso });
    const studente = Wallet.createRandom();
    const token = await accedi(app, studente);
    const erroreConsole = t.mock.method(console, "error");

    const risposta = await request(app).get("/api/registro/me").set("Authorization", `Bearer ${token}`);

    assert.equal(risposta.status, 500);
    assert.deepEqual(risposta.body, { errore: "Errore interno del server." });
    // Express stamperebbe l'errore con setImmediate, dopo la risposta: si aspetta un giro prima di contare.
    await new Promise((risolvi) => setImmediate(risolvi));
    assert.equal(erroreConsole.mock.callCount(), 0);
  });
});
