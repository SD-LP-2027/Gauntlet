import { expect } from "chai";
import { network } from "hardhat";

import { riusaFirma } from "../../scripts/laboratorio/riusa-firma.js";

const { ethers, networkHelpers } = await network.create();

const COSTO_ISTANZA = ethers.parseEther("0.001");
const IMPORTO = ethers.parseEther("0.0001");
const SALDO_INIZIALE = COSTO_ISTANZA - IMPORTO; // 0.0009 ether: la fabbrica riscatta il primo buono

// Seconda firma valida dello stesso messaggio: (r, n - s, v invertito). I byte si concatenano a
// mano perché ethers.Signature rifiuta un s alto.
function rendiMalleabile(firma: string): string {
  const { r, s, v } = ethers.Signature.from(firma);
  return ethers.concat([r, ethers.toBeHex(ethers.N - BigInt(s), 32), ethers.toBeHex(v === 27 ? 28 : 27, 1)]);
}

describe("Livello 3 - Il Buono firmato", function () {
  // Account della sezione 11 di docs/interfacce.md; il n. 3 fa la parte di Gauntlet.
  async function fabbricaFixture() {
    const account = await ethers.getSigners();
    const [docente, studente, , gauntlet] = account;
    const destinatario = account[8];
    const firma = await docente.signMessage(
      ethers.getBytes(ethers.solidityPackedKeccak256(["address", "uint256"], [destinatario.address, IMPORTO])),
    );
    const fabbrica = await ethers.deployContract(
      "FabbricaBuono",
      [gauntlet.address, docente.address, destinatario.address, IMPORTO, firma],
      gauntlet,
    );

    async function nuovaIstanza() {
      // staticCall simula la chiamata senza transazione e restituisce l'indirizzo che verrà creato.
      const indirizzo = await fabbrica.creaIstanza.staticCall(studente.address, { value: COSTO_ISTANZA });
      const creazione = await fabbrica.creaIstanza(studente.address, { value: COSTO_ISTANZA });
      const buono = await ethers.getContractAt("BuonoFirmato", indirizzo, studente);
      return { indirizzo, creazione, buono };
    }
    return { fabbrica, docente, studente, destinatario, firma, nuovaIstanza };
  }

  async function conIstanzaFixture() {
    const dati = await fabbricaFixture();
    return { ...dati, ...(await dati.nuovaIstanza()) };
  }

  describe("FabbricaBuono", function () {
    it("creaIstanza lascia 0.0009 ether, paga il destinatario e pubblica la firma nell'evento", async function () {
      const { fabbrica, studente, destinatario, firma, indirizzo, creazione, buono } =
        await networkHelpers.loadFixture(conIstanzaFixture);

      await expect(creazione).to.emit(fabbrica, "IstanzaGenerata").withArgs(studente.address, indirizzo);
      await expect(creazione)
        .to.emit(buono, "BuonoRiscattato")
        .withArgs(destinatario.address, IMPORTO, firma);
      await expect(creazione).to.changeEtherBalances(ethers, [buono, destinatario], [SALDO_INIZIALE, IMPORTO]);
      expect(await ethers.provider.getBalance(indirizzo)).to.equal(SALDO_INIZIALE);
    });

    it("creaIstanza con un importo diverso da COSTO_ISTANZA fa revert con ImportoErrato", async function () {
      const { fabbrica, studente } = await networkHelpers.loadFixture(fabbricaFixture);

      for (const value of [0n, COSTO_ISTANZA - 1n, COSTO_ISTANZA + 1n]) {
        await expect(fabbrica.creaIstanza(studente.address, { value })).to.be.revertedWithCustomError(
          fabbrica,
          "ImportoErrato",
        );
      }
    });

    it("creaIstanza da un indirizzo diverso da Gauntlet fa revert con SoloGauntlet", async function () {
      const { fabbrica, studente } = await networkHelpers.loadFixture(fabbricaFixture);

      await expect(
        fabbrica.connect(studente).creaIstanza(studente.address, { value: COSTO_ISTANZA }),
      ).to.be.revertedWithCustomError(fabbrica, "SoloGauntlet");
    });

    it("nome e punti restituiscono i dati del livello", async function () {
      const { fabbrica } = await networkHelpers.loadFixture(fabbricaFixture);

      expect(await fabbrica.nome()).to.equal("Il Buono firmato");
      expect(await fabbrica.punti()).to.equal(100n);
    });
  });

  describe("attacco al BuonoFirmato vulnerabile", function () {
    it("la stessa firma riusata 9 volte svuota l'istanza e verifica diventa true", async function () {
      const { fabbrica, studente, destinatario, firma, indirizzo, buono } =
        await networkHelpers.loadFixture(conIstanzaFixture);
      const primaDelRiuso = await ethers.provider.getBalance(destinatario.address);
      expect(await fabbrica.verifica(indirizzo, studente.address)).to.equal(false);

      expect(await riusaFirma(ethers, indirizzo)).to.equal(9);

      expect(await ethers.provider.getBalance(indirizzo)).to.equal(0n);
      expect(await ethers.provider.getBalance(destinatario.address)).to.equal(primaDelRiuso + SALDO_INIZIALE);
      expect(await fabbrica.verifica(indirizzo, studente.address)).to.equal(true);
      // La firma è ancora accettata: mancano solo gli ETH.
      await expect(buono.riscatta(destinatario.address, IMPORTO, firma)).to.be.revertedWith("Invio fallito");
    });

    it("1 wei forzato da un estraneo non blocca la soluzione: resta meno di un buono e verifica è true", async function () {
      const { fabbrica, docente, studente, indirizzo } = await networkHelpers.loadFixture(conIstanzaFixture);

      // Un estraneo (qui il n. 0) forza 1 wei con selfdestruct (la tecnica del livello 4).
      await ethers.deployContract("Forzatore", [indirizzo], { signer: docente, value: 1n });
      expect(await riusaFirma(ethers, indirizzo)).to.equal(9);

      expect(await ethers.provider.getBalance(indirizzo)).to.equal(1n);
      expect(await fabbrica.verifica(indirizzo, studente.address)).to.equal(true);
    });

    it("riusaFirma lancia un errore se l'istanza non ha eventi BuonoRiscattato", async function () {
      const { docente } = await networkHelpers.loadFixture(fabbricaFixture);
      const vuoto = await ethers.deployContract("BuonoFirmato", [docente.address]);

      let messaggio = "";
      try {
        await riusaFirma(ethers, await vuoto.getAddress());
      } catch (errore) {
        messaggio = (errore as Error).message;
      }
      expect(messaggio).to.contain("Nessun evento BuonoRiscattato");
    });

    it("la firma letta sulla prima istanza è accettata anche dalla seconda", async function () {
      const { destinatario, buono, nuovaIstanza } = await networkHelpers.loadFixture(conIstanzaFixture);
      const [evento] = await buono.queryFilter(buono.filters.BuonoRiscattato());
      const { buono: seconda } = await nuovaIstanza();

      await expect(
        seconda.riscatta(evento.args.destinatario, evento.args.importo, evento.args.firma),
      ).to.changeEtherBalances(ethers, [seconda, destinatario], [-IMPORTO, IMPORTO]);
    });

    it("la firma malleabile, diversa dall'originale, è accettata", async function () {
      const { destinatario, firma, buono } = await networkHelpers.loadFixture(conIstanzaFixture);
      const malleabile = rendiMalleabile(firma);
      expect(malleabile).to.not.equal(firma);

      await expect(buono.riscatta(destinatario.address, IMPORTO, malleabile)).to.changeEtherBalances(
        ethers,
        [buono, destinatario],
        [-IMPORTO, IMPORTO],
      );
    });

    it("importo cambiato, lunghezza sbagliata e 65 byte a zero fanno revert con Firma non valida", async function () {
      const { destinatario, firma, buono } = await networkHelpers.loadFixture(conIstanzaFixture);

      await expect(buono.riscatta(destinatario.address, IMPORTO + 1n, firma)).to.be.revertedWith("Firma non valida");
      for (const errata of [ethers.dataSlice(firma, 0, 64), ethers.concat([firma, "0x00"]), "0x" + "00".repeat(65)]) {
        await expect(buono.riscatta(destinatario.address, IMPORTO, errata)).to.be.revertedWith("Firma non valida");
      }
    });
  });

  describe("BuonoCorretto", function () {
    type Buono = { destinatario: string; importo: bigint; nonce: bigint; scadenza: bigint };
    const tipi = {
      Buono: [
        { name: "destinatario", type: "address" },
        { name: "importo", type: "uint256" },
        { name: "nonce", type: "uint256" },
        { name: "scadenza", type: "uint256" },
      ],
    };

    async function correttoFixture() {
      const account = await ethers.getSigners();
      const [docente, studente] = account;
      const destinatario = account[8];
      const { chainId } = await ethers.provider.getNetwork();

      async function nuovoCorretto() {
        return ethers.deployContract("BuonoCorretto", [docente.address], { value: COSTO_ISTANZA });
      }
      // Il docente firma il buono per il contratto indicato: il suo indirizzo è nel dominio.
      async function firmaPer(contratto: string, daFirmare: Buono) {
        const dominio = { name: "Gauntlet Buoni", version: "1", chainId, verifyingContract: contratto };
        return docente.signTypedData(dominio, tipi, daFirmare);
      }

      const corretto = (await nuovoCorretto()).connect(studente);
      const scadenza = BigInt(await networkHelpers.time.latest()) + 3600n;
      const buono: Buono = { destinatario: destinatario.address, importo: IMPORTO, nonce: 0n, scadenza };
      const firma = await firmaPer(await corretto.getAddress(), buono);
      return { corretto, destinatario, buono, firma, nuovoCorretto, firmaPer };
    }

    it("il primo riscatto paga il destinatario, il secondo fa revert con BuonoGiaUsato", async function () {
      const { corretto, destinatario, buono, firma } = await networkHelpers.loadFixture(correttoFixture);

      const riscatto = await corretto.riscatta(buono, firma);
      await expect(riscatto)
        .to.emit(corretto, "BuonoRiscattato")
        .withArgs(destinatario.address, IMPORTO, firma);
      await expect(riscatto).to.changeEtherBalances(ethers, [corretto, destinatario], [-IMPORTO, IMPORTO]);

      await expect(corretto.riscatta(buono, firma)).to.be.revertedWithCustomError(corretto, "BuonoGiaUsato");
      expect(await ethers.provider.getBalance(await corretto.getAddress())).to.equal(SALDO_INIZIALE);
    });

    it("la firma fatta per un altro BuonoCorretto fa revert con FirmaNonValida", async function () {
      const { corretto, buono, nuovoCorretto, firmaPer } = await networkHelpers.loadFixture(correttoFixture);
      const altro = await nuovoCorretto();
      const firmaAltro = await firmaPer(await altro.getAddress(), buono);

      await expect(corretto.riscatta(buono, firmaAltro)).to.be.revertedWithCustomError(corretto, "FirmaNonValida");
      // Sul contratto per cui è stata fatta, la stessa firma è valida.
      await expect(altro.riscatta(buono, firmaAltro)).to.emit(altro, "BuonoRiscattato");
    });

    it("la firma malleabile fa revert con ECDSAInvalidSignatureS", async function () {
      const { corretto, buono, firma } = await networkHelpers.loadFixture(correttoFixture);

      await expect(corretto.riscatta(buono, rendiMalleabile(firma))).to.be.revertedWithCustomError(
        corretto,
        "ECDSAInvalidSignatureS",
      );
    });

    it("un buono scaduto fa revert con BuonoScaduto", async function () {
      const { corretto, buono, firma } = await networkHelpers.loadFixture(correttoFixture);
      await networkHelpers.time.increaseTo(buono.scadenza + 1n);

      await expect(corretto.riscatta(buono, firma)).to.be.revertedWithCustomError(corretto, "BuonoScaduto");
    });

    it("due buoni uguali ma con nonce diverso si riscattano entrambi", async function () {
      const { corretto, destinatario, buono, firma, firmaPer } =
        await networkHelpers.loadFixture(correttoFixture);
      const secondo = { ...buono, nonce: 1n };
      const secondaFirma = await firmaPer(await corretto.getAddress(), secondo);

      for (const [b, f] of [[buono, firma], [secondo, secondaFirma]] as const) {
        await expect(corretto.riscatta(b, f)).to.changeEtherBalances(
          ethers,
          [corretto, destinatario],
          [-IMPORTO, IMPORTO],
        );
      }
    });
  });
});
