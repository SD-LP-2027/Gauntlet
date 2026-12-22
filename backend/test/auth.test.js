import { test, describe } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { Wallet } from "ethers";
import { creaApp } from "../server.js";

const ORIGINE = "http://localhost:5173";
const CINQUE_MINUTI = 5 * 60 * 1000;

/**
 * Chiede una sfida per l'indirizzo e controlla che la risposta sia 200.
 * @returns {Promise<{ messaggio: string, scadenza: string }>}
 */
async function chiediSfida(app, indirizzo) {
  const risposta = await request(app).get("/api/auth/sfida").query({ indirizzo });
  assert.equal(risposta.status, 200);
  return risposta.body;
}

/** Invia indirizzo e firma a POST /api/auth/verifica. */
function inviaFirma(app, indirizzo, firma) {
  return request(app).post("/api/auth/verifica").send({ indirizzo, firma });
}

describe("GET /api/auth/sfida", () => {
  test("restituisce il messaggio della sezione 6.2 con indirizzo checksum, URI, Chain ID, nonce e date", async () => {
    let adesso = Date.parse("2027-01-05T10:00:00.000Z");
    const app = creaApp({ origine: ORIGINE, ora: () => adesso });
    const wallet = Wallet.createRandom();

    // L'indirizzo si manda in minuscolo: nel messaggio deve tornare in forma checksum.
    const { messaggio, scadenza } = await chiediSfida(app, wallet.address.toLowerCase());
    const righe = messaggio.split("\n");

    assert.equal(righe.length, 10);
    assert.equal(righe[0], "Gauntlet vuole che tu acceda con il tuo account Ethereum:");
    assert.equal(righe[1], wallet.address);
    assert.equal(righe[2], "");
    assert.equal(righe[3], "Questa firma serve solo ad accedere e non autorizza alcuna transazione.");
    assert.equal(righe[4], "");
    assert.equal(righe[5], "URI: http://localhost:5173");
    assert.equal(righe[6], "Chain ID: 31337");
    assert.match(righe[7], /^Nonce: [0-9a-f]{32}$/);
    assert.equal(righe[8], "Emesso il: 2027-01-05T10:00:00.000Z");
    assert.equal(righe[9], "Scade il: 2027-01-05T10:05:00.000Z");
    assert.equal(scadenza, "2027-01-05T10:05:00.000Z");
  });

  test("indirizzo non valido o mancante: 400", async () => {
    let adesso = Date.parse("2027-01-05T10:00:00.000Z");
    const app = creaApp({ origine: ORIGINE, ora: () => adesso });

    const nonValido = await request(app).get("/api/auth/sfida").query({ indirizzo: "0x123" });
    assert.equal(nonValido.status, 400);
    assert.equal(typeof nonValido.body.errore, "string");

    const mancante = await request(app).get("/api/auth/sfida");
    assert.equal(mancante.status, 400);
  });
});

describe("POST /api/auth/verifica", () => {
  test("login con firma valida: 200 con token di 64 caratteri esadecimali, valido 1 ora", async () => {
    let adesso = Date.parse("2027-01-05T10:00:00.000Z");
    const app = creaApp({ origine: ORIGINE, ora: () => adesso });
    const wallet = Wallet.createRandom();

    const { messaggio } = await chiediSfida(app, wallet.address);
    const firma = await wallet.signMessage(messaggio);
    const risposta = await inviaFirma(app, wallet.address, firma);

    assert.equal(risposta.status, 200);
    assert.match(risposta.body.token, /^[0-9a-f]{64}$/);
    assert.equal(risposta.body.scadenza, "2027-01-05T11:00:00.000Z");
  });

  test("firma di un altro indirizzo: 401", async () => {
    let adesso = Date.parse("2027-01-05T10:00:00.000Z");
    const app = creaApp({ origine: ORIGINE, ora: () => adesso });
    const vittima = Wallet.createRandom();
    const attaccante = Wallet.createRandom();

    const { messaggio } = await chiediSfida(app, vittima.address);
    const firmaSbagliata = await attaccante.signMessage(messaggio);
    const risposta = await inviaFirma(app, vittima.address, firmaSbagliata);

    assert.equal(risposta.status, 401);
  });

  test("un tentativo fallito consuma il nonce: la firma giusta dopo è rifiutata (401)", async () => {
    let adesso = Date.parse("2027-01-05T10:00:00.000Z");
    const app = creaApp({ origine: ORIGINE, ora: () => adesso });
    const wallet = Wallet.createRandom();
    const altro = Wallet.createRandom();

    const { messaggio } = await chiediSfida(app, wallet.address);
    const tentativo = await inviaFirma(app, wallet.address, await altro.signMessage(messaggio));
    assert.equal(tentativo.status, 401);

    const risposta = await inviaFirma(app, wallet.address, await wallet.signMessage(messaggio));
    assert.equal(risposta.status, 401);
  });

  test("stesso nonce usato una seconda volta: 401", async () => {
    let adesso = Date.parse("2027-01-05T10:00:00.000Z");
    const app = creaApp({ origine: ORIGINE, ora: () => adesso });
    const wallet = Wallet.createRandom();

    const { messaggio } = await chiediSfida(app, wallet.address);
    const firma = await wallet.signMessage(messaggio);

    const prima = await inviaFirma(app, wallet.address, firma);
    assert.equal(prima.status, 200);

    const seconda = await inviaFirma(app, wallet.address, firma);
    assert.equal(seconda.status, 401);
  });

  test("una nuova sfida sostituisce la precedente: la firma del vecchio messaggio è rifiutata (401)", async () => {
    let adesso = Date.parse("2027-01-05T10:00:00.000Z");
    const app = creaApp({ origine: ORIGINE, ora: () => adesso });
    const wallet = Wallet.createRandom();

    const vecchia = await chiediSfida(app, wallet.address);
    await chiediSfida(app, wallet.address);

    const risposta = await inviaFirma(app, wallet.address, await wallet.signMessage(vecchia.messaggio));
    assert.equal(risposta.status, 401);
  });

  test("nonce scaduto (5 minuti + 1 ms): 401", async () => {
    let adesso = Date.parse("2027-01-05T10:00:00.000Z");
    const app = creaApp({ origine: ORIGINE, ora: () => adesso });
    const wallet = Wallet.createRandom();

    const { messaggio } = await chiediSfida(app, wallet.address);
    const firma = await wallet.signMessage(messaggio);

    adesso += CINQUE_MINUTI + 1;
    const risposta = await inviaFirma(app, wallet.address, firma);

    assert.equal(risposta.status, 401);
  });

  test("dati mancanti o non validi: 400", async () => {
    let adesso = Date.parse("2027-01-05T10:00:00.000Z");
    const app = creaApp({ origine: ORIGINE, ora: () => adesso });
    const wallet = Wallet.createRandom();

    const corpi = [
      {},
      { indirizzo: wallet.address },
      { firma: "0x1234" },
      { indirizzo: wallet.address, firma: 1234 },
      { indirizzo: "0x123", firma: "0x1234" },
    ];
    for (const corpo of corpi) {
      const risposta = await request(app).post("/api/auth/verifica").send(corpo);
      assert.equal(risposta.status, 400, `corpo: ${JSON.stringify(corpo)}`);
    }

    const senzaCorpo = await request(app).post("/api/auth/verifica");
    assert.equal(senzaCorpo.status, 400);
  });

  test("corpo che non è JSON valido: 400 con messaggio generico e niente console.error", async (t) => {
    let adesso = Date.parse("2027-01-05T10:00:00.000Z");
    const app = creaApp({ origine: ORIGINE, ora: () => adesso });
    const erroreConsole = t.mock.method(console, "error");

    const risposta = await request(app)
      .post("/api/auth/verifica")
      .set("Content-Type", "application/json")
      .send("{non è json");

    assert.equal(risposta.status, 400);
    assert.deepEqual(risposta.body, { errore: "Il corpo della richiesta non è JSON valido." });
    // Express stamperebbe l'errore con setImmediate, dopo la risposta: si aspetta un giro prima di contare.
    await new Promise((risolvi) => setImmediate(risolvi));
    assert.equal(erroreConsole.mock.callCount(), 0);
  });
});
