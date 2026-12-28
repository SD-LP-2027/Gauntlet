import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.create();

const COSTO_ISTANZA = ethers.parseEther("0.001");
const DEPOSITO = ethers.parseEther("0.0001");

describe("Livello 1 - Il Caveau", function () {
  // Un account di Hardhat fa la parte di Gauntlet: l'integrazione vera è fuori da questi test.
  async function fabbricaFixture() {
    const [gauntlet, studente, altro] = await ethers.getSigners();
    const fabbrica = await ethers.deployContract("FabbricaCaveau", [gauntlet.address]);
    return { fabbrica, gauntlet, studente, altro };
  }

  // Come fabbricaFixture, ma con un Caveau già creato e il ladro pronto ad attaccarlo.
  async function conIstanzaFixture() {
    const dati = await fabbricaFixture();
    const { fabbrica, studente } = dati;
    // staticCall simula la chiamata senza transazione e restituisce l'indirizzo che verrà creato.
    const indirizzo = await fabbrica.creaIstanza.staticCall(studente.address, { value: COSTO_ISTANZA });
    const creazione = await fabbrica.creaIstanza(studente.address, { value: COSTO_ISTANZA });
    const caveau = await ethers.getContractAt("Caveau", indirizzo);
    const ladro = await ethers.deployContract("LadroCaveau", [indirizzo], studente);
    return { ...dati, indirizzo, creazione, caveau, ladro };
  }

  describe("FabbricaCaveau", function () {
    it("creaIstanza crea un Caveau con 0.001 ether a nome della fabbrica ed emette IstanzaGenerata", async function () {
      const { fabbrica, studente, indirizzo, creazione, caveau } =
        await networkHelpers.loadFixture(conIstanzaFixture);

      await expect(creazione).to.emit(fabbrica, "IstanzaGenerata").withArgs(studente.address, indirizzo);
      expect(await ethers.provider.getBalance(indirizzo)).to.equal(COSTO_ISTANZA);
      expect(await caveau.saldi(await fabbrica.getAddress())).to.equal(COSTO_ISTANZA);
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

      expect(await fabbrica.nome()).to.equal("Il Caveau");
      expect(await fabbrica.punti()).to.equal(100n);
    });
  });

  describe("attacco al Caveau vulnerabile", function () {
    it("il ladro svuota il Caveau con 11 prelievi annidati", async function () {
      const { indirizzo, caveau, ladro } = await networkHelpers.loadFixture(conIstanzaFixture);

      await ladro.attacca({ value: DEPOSITO });

      expect(await ethers.provider.getBalance(indirizzo)).to.equal(0n);
      expect(await ethers.provider.getBalance(await ladro.getAddress())).to.equal(COSTO_ISTANZA + DEPOSITO);
      const prelievi = await caveau.queryFilter(caveau.filters.Prelievo());
      expect(prelievi.length).to.equal(11);
    });

    it("verifica è false prima dell'attacco e true dopo", async function () {
      const { fabbrica, studente, indirizzo, ladro } = await networkHelpers.loadFixture(conIstanzaFixture);

      expect(await fabbrica.verifica(indirizzo, studente.address)).to.equal(false);
      await ladro.attacca({ value: DEPOSITO });
      expect(await fabbrica.verifica(indirizzo, studente.address)).to.equal(true);
    });

    it("1 wei forzato da un estraneo non blocca la soluzione: resta sotto SOGLIA_SVUOTATO e verifica è true", async function () {
      const { fabbrica, studente, altro, indirizzo, ladro } = await networkHelpers.loadFixture(conIstanzaFixture);
      expect(await fabbrica.SOGLIA_SVUOTATO()).to.equal(DEPOSITO);

      // L'estraneo forza 1 wei con selfdestruct (la tecnica del livello 4).
      await ethers.deployContract("Forzatore", [indirizzo], { signer: altro, value: 1n });
      await ladro.attacca({ value: DEPOSITO });

      expect(await ethers.provider.getBalance(indirizzo)).to.equal(1n);
      expect(await fabbrica.verifica(indirizzo, studente.address)).to.equal(true);
    });

    it("attacca con un importo diverso da DEPOSITO fa revert con ImportoErrato", async function () {
      const { ladro } = await networkHelpers.loadFixture(conIstanzaFixture);

      for (const value of [0n, DEPOSITO - 1n, DEPOSITO + 1n]) {
        await expect(ladro.attacca({ value })).to.be.revertedWithCustomError(ladro, "ImportoErrato");
      }
    });
  });

  describe("CaveauCorretto", function () {
    // Stessa situazione del livello: 0.001 ether depositati da un altro utente e lo stesso ladro.
    async function correttoFixture() {
      const [vittima, studente] = await ethers.getSigners();
      const corretto = await ethers.deployContract("CaveauCorretto");
      const indirizzo = await corretto.getAddress();
      await corretto.connect(vittima).deposita({ value: COSTO_ISTANZA });
      const ladro = await ethers.deployContract("LadroCaveau", [indirizzo], studente);
      return { corretto, indirizzo, ladro, studente };
    }

    it("lo stesso attacco fa revert con InvioFallito e il saldo resta 0.001 ether", async function () {
      const { corretto, indirizzo, ladro } = await networkHelpers.loadFixture(correttoFixture);

      // La call assorbe l'errore del ReentrancyGuard: fuori arriva solo InvioFallito.
      await expect(ladro.attacca({ value: DEPOSITO })).to.be.revertedWithCustomError(corretto, "InvioFallito");
      expect(await ethers.provider.getBalance(indirizzo)).to.equal(COSTO_ISTANZA);
      expect(await corretto.saldi(await ladro.getAddress())).to.equal(0n);
    });

    it("un utente onesto preleva il suo saldo, ma una seconda volta riceve NienteDaPrelevare", async function () {
      const { corretto, indirizzo, studente } = await networkHelpers.loadFixture(correttoFixture);
      const daStudente = corretto.connect(studente);

      await expect(daStudente.deposita({ value: DEPOSITO }))
        .to.emit(corretto, "Deposito")
        .withArgs(studente.address, DEPOSITO);
      const prelievo = await daStudente.preleva();
      await expect(prelievo).to.emit(corretto, "Prelievo").withArgs(studente.address, DEPOSITO);
      await expect(prelievo).to.changeEtherBalances(ethers, [studente, corretto], [DEPOSITO, -DEPOSITO]);

      await expect(daStudente.preleva()).to.be.revertedWithCustomError(corretto, "NienteDaPrelevare");
      expect(await ethers.provider.getBalance(indirizzo)).to.equal(COSTO_ISTANZA);
    });
  });
});
