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

    it("attacca con un importo diverso da DEPOSITO fa revert con ImportoErrato", async function () {
      const { ladro } = await networkHelpers.loadFixture(conIstanzaFixture);

      for (const value of [0n, DEPOSITO - 1n, DEPOSITO + 1n]) {
        await expect(ladro.attacca({ value })).to.be.revertedWithCustomError(ladro, "ImportoErrato");
      }
    });
  });
});
