import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.create();

const COSTO_ISTANZA = ethers.parseEther("0.001");
const QUOTA = ethers.parseEther("0.0001");
const OBIETTIVO = ethers.parseEther("0.002");

describe("Livello 4 - Il Salvadanaio", function () {
  // Un account di Hardhat fa la parte di Gauntlet: l'integrazione vera è fuori da questi test.
  async function fabbricaFixture() {
    const [gauntlet, studente, altro] = await ethers.getSigners();
    const fabbrica = await ethers.deployContract("FabbricaSalvadanaio", [gauntlet.address]);
    return { fabbrica, gauntlet, studente, altro };
  }

  // Come fabbricaFixture, ma con un Salvadanaio già creato (10 quote).
  async function conIstanzaFixture() {
    const dati = await fabbricaFixture();
    const { fabbrica, studente } = dati;
    // staticCall simula la chiamata senza transazione e restituisce l'indirizzo che verrà creato.
    const indirizzo = await fabbrica.creaIstanza.staticCall(studente.address, { value: COSTO_ISTANZA });
    const creazione = await fabbrica.creaIstanza(studente.address, { value: COSTO_ISTANZA });
    const salvadanaio = await ethers.getContractAt("Salvadanaio", indirizzo);
    return { ...dati, indirizzo, creazione, salvadanaio };
  }

  // Come conIstanzaFixture, ma con il Salvadanaio riempito fino all'obiettivo (20 quote).
  async function pienoFixture() {
    const dati = await conIstanzaFixture();
    for (let i = 0; i < 10; i++) {
      await dati.salvadanaio.versa({ value: QUOTA });
    }
    return dati;
  }

  // L'attacco è il solo deploy del Forzatore con 1 wei.
  async function forza(indirizzo: string) {
    return ethers.deployContract("Forzatore", [indirizzo], { value: 1n });
  }

  describe("FabbricaSalvadanaio", function () {
    it("creaIstanza crea un Salvadanaio con 0.001 ether per lo studente ed emette IstanzaGenerata", async function () {
      const { fabbrica, studente, indirizzo, creazione, salvadanaio } =
        await networkHelpers.loadFixture(conIstanzaFixture);

      await expect(creazione).to.emit(fabbrica, "IstanzaGenerata").withArgs(studente.address, indirizzo);
      expect(await ethers.provider.getBalance(indirizzo)).to.equal(COSTO_ISTANZA);
      expect(await salvadanaio.beneficiario()).to.equal(studente.address);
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

      expect(await fabbrica.nome()).to.equal("Il Salvadanaio");
      expect(await fabbrica.punti()).to.equal(100n);
    });
  });

  describe("Salvadanaio senza attacco", function () {
    it("dopo 10 versamenti rompi paga 0.002 ether allo studente e verifica resta false", async function () {
      const { fabbrica, studente, indirizzo, salvadanaio } = await networkHelpers.loadFixture(conIstanzaFixture);

      await expect(salvadanaio.rompi()).to.be.revertedWith("Obiettivo non raggiunto");
      for (let i = 0; i < 10; i++) {
        await salvadanaio.versa({ value: QUOTA });
      }
      await expect(salvadanaio.versa({ value: QUOTA })).to.be.revertedWith("Salvadanaio pieno");
      expect(await fabbrica.verifica(indirizzo, studente.address)).to.equal(false);

      await expect(salvadanaio.rompi()).to.changeEtherBalances(
        ethers,
        [studente, salvadanaio],
        [OBIETTIVO, -OBIETTIVO],
      );
      expect(await fabbrica.verifica(indirizzo, studente.address)).to.equal(false);
    });

    it("versa con un importo diverso da QUOTA e un invio diretto di ETH vengono respinti", async function () {
      const { indirizzo, salvadanaio, altro } = await networkHelpers.loadFixture(conIstanzaFixture);

      for (const value of [0n, QUOTA - 1n, QUOTA + 1n]) {
        await expect(salvadanaio.versa({ value })).to.be.revertedWith("Quota errata");
      }
      await expect(altro.sendTransaction({ to: indirizzo, value: 1n })).to.revert(ethers);
    });
  });

  describe("attacco al Salvadanaio vulnerabile", function () {
    it("1 wei forzato a salvadanaio pieno: versa e rompi falliscono e verifica diventa true", async function () {
      const { fabbrica, studente, indirizzo, salvadanaio } = await networkHelpers.loadFixture(pienoFixture);

      expect(await fabbrica.verifica(indirizzo, studente.address)).to.equal(false);
      await forza(indirizzo);

      expect(await fabbrica.verifica(indirizzo, studente.address)).to.equal(true);
      await expect(salvadanaio.versa({ value: QUOTA })).to.be.revertedWith("Salvadanaio pieno");
      await expect(salvadanaio.rompi()).to.be.revertedWith("Obiettivo non raggiunto");
    });

    it("1 wei forzato subito: versa riesce solo 9 volte e rompi fallisce sempre", async function () {
      const { fabbrica, studente, indirizzo, salvadanaio } = await networkHelpers.loadFixture(conIstanzaFixture);

      await forza(indirizzo);
      expect(await fabbrica.verifica(indirizzo, studente.address)).to.equal(true);
      await expect(salvadanaio.rompi()).to.be.revertedWith("Obiettivo non raggiunto");

      for (let i = 0; i < 9; i++) {
        await salvadanaio.versa({ value: QUOTA });
        await expect(salvadanaio.rompi()).to.be.revertedWith("Obiettivo non raggiunto");
      }
      // 19 quote + 1 wei: un'altra quota salterebbe oltre l'obiettivo senza mai essergli uguale.
      expect(await ethers.provider.getBalance(indirizzo)).to.equal(QUOTA * 19n + 1n);
      await expect(salvadanaio.versa({ value: QUOTA })).to.be.revertedWith("Salvadanaio pieno");
      await expect(salvadanaio.rompi()).to.be.revertedWith("Obiettivo non raggiunto");
      expect(await fabbrica.verifica(indirizzo, studente.address)).to.equal(true);
    });

    it("il Forzatore non lascia codice sulla catena e il bersaglio riceve 1 wei", async function () {
      const { indirizzo } = await networkHelpers.loadFixture(conIstanzaFixture);

      const forzatore = await forza(indirizzo);

      expect(await ethers.provider.getCode(await forzatore.getAddress())).to.equal("0x");
      expect(await ethers.provider.getBalance(indirizzo)).to.equal(COSTO_ISTANZA + 1n);
    });
  });

  describe("SalvadanaioCorretto", function () {
    // Stessa situazione del livello: 10 quote e lo studente come beneficiario.
    async function correttoFixture() {
      const [, studente, altro] = await ethers.getSigners();
      const corretto = await ethers.deployContract("SalvadanaioCorretto", [studente.address], {
        value: COSTO_ISTANZA,
      });
      const indirizzo = await corretto.getAddress();
      return { corretto, indirizzo, studente, altro };
    }

    // Il Forzatore attacca subito, poi il salvadanaio viene riempito e rotto lo stesso.
    async function rottoDopoAttaccoFixture() {
      const dati = await correttoFixture();
      const { corretto, indirizzo } = dati;
      await forza(indirizzo);
      const totaleDopoAttacco = await corretto.totaleVersato();
      for (let i = 0; i < 10; i++) {
        await corretto.versa({ value: QUOTA });
      }
      const rottura = await corretto.rompi();
      return { ...dati, totaleDopoAttacco, rottura };
    }

    it("dopo lo stesso attacco 10 versamenti riescono e rompi paga esattamente 0.002 ether", async function () {
      const { corretto, studente, totaleDopoAttacco, rottura } =
        await networkHelpers.loadFixture(rottoDopoAttaccoFixture);

      expect(totaleDopoAttacco).to.equal(COSTO_ISTANZA);
      await expect(rottura).to.emit(corretto, "Rottura").withArgs(studente.address, OBIETTIVO);
      await expect(rottura).to.changeEtherBalances(ethers, [studente, corretto], [OBIETTIVO, -OBIETTIVO]);
      expect(await corretto.totaleVersato()).to.equal(0n);
    });

    it("solo il beneficiario recupera il wei rimasto, e una volta sola", async function () {
      const { corretto, indirizzo, studente, altro } =
        await networkHelpers.loadFixture(rottoDopoAttaccoFixture);
      expect(await ethers.provider.getBalance(indirizzo)).to.equal(1n);

      await expect(corretto.connect(altro).recuperaEccedenza()).to.be.revertedWithCustomError(
        corretto,
        "SoloBeneficiario",
      );

      const recupero = await corretto.connect(studente).recuperaEccedenza();
      await expect(recupero).to.emit(corretto, "EccedenzaRecuperata").withArgs(studente.address, 1n);
      await expect(recupero).to.changeEtherBalances(ethers, [studente, corretto], [1n, -1n]);

      await expect(corretto.connect(studente).recuperaEccedenza()).to.be.revertedWithCustomError(
        corretto,
        "NessunaEccedenza",
      );
    });

    it("versa e rompi rispettano quota e obiettivo", async function () {
      const { corretto, altro } = await networkHelpers.loadFixture(correttoFixture);

      for (const value of [0n, QUOTA - 1n, QUOTA + 1n]) {
        await expect(corretto.versa({ value })).to.be.revertedWithCustomError(corretto, "QuotaErrata");
      }
      await expect(corretto.rompi()).to.be.revertedWithCustomError(corretto, "ObiettivoNonRaggiunto");

      for (let i = 0; i < 10; i++) {
        await expect(corretto.connect(altro).versa({ value: QUOTA }))
          .to.emit(corretto, "Versamento")
          .withArgs(altro.address, QUOTA);
      }
      await expect(corretto.versa({ value: QUOTA })).to.be.revertedWithCustomError(corretto, "SalvadanaioPieno");
    });
  });
});
