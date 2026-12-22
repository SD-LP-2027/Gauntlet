import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.create();

describe("Gauntlet", function () {
  // Il docente fa il deploy di Attestato e Gauntlet, dà a Gauntlet il ruolo CONIATORE (a mano, come
  // dice la issue) e registra il LivelloFinto, che diventa il livello 0.
  async function gauntletFixture() {
    const [docente, studente, altro] = await ethers.getSigners();
    const attestato = await ethers.deployContract("Attestato");
    const gauntlet = await ethers.deployContract("Gauntlet", [await attestato.getAddress()]);
    const CONIATORE = await attestato.CONIATORE();
    await attestato.connect(docente).grantRole(CONIATORE, await gauntlet.getAddress());
    const livelloFinto = await ethers.deployContract("LivelloFinto", [await gauntlet.getAddress()]);
    await gauntlet.connect(docente).registraLivello(await livelloFinto.getAddress());
    const DOCENTE = await gauntlet.DOCENTE();
    const costo = await livelloFinto.COSTO_ISTANZA();
    return { attestato, gauntlet, livelloFinto, DOCENTE, costo, docente, studente, altro };
  }

  // Come gauntletFixture, ma lo studente ha già creato un'istanza del livello 0 (non ancora risolta).
  async function conIstanzaFixture() {
    const dati = await gauntletFixture();
    const daStudente = dati.gauntlet.connect(dati.studente);
    // staticCall simula la chiamata senza transazione e restituisce l'indirizzo che verrà creato.
    const indirizzo = await daStudente.creaIstanza.staticCall(0, { value: dati.costo });
    await daStudente.creaIstanza(0, { value: dati.costo });
    const istanza = await ethers.getContractAt("IstanzaFinta", indirizzo);
    return { ...dati, indirizzo, istanza };
  }

  describe("ruoli e registro dei livelli", function () {
    it("il costruttore salva l'Attestato e dà DEFAULT_ADMIN_ROLE e DOCENTE a chi fa il deploy", async function () {
      const { attestato, gauntlet, DOCENTE, docente, studente } = await networkHelpers.loadFixture(gauntletFixture);

      expect(await gauntlet.attestato()).to.equal(await attestato.getAddress());
      expect(await gauntlet.hasRole(await gauntlet.DEFAULT_ADMIN_ROLE(), docente.address)).to.equal(true);
      expect(await gauntlet.hasRole(DOCENTE, docente.address)).to.equal(true);
      expect(await gauntlet.hasRole(DOCENTE, studente.address)).to.equal(false);
    });

    it("registraLivello: il docente registra un livello già attivo, con id = indice ed evento LivelloRegistrato", async function () {
      const { gauntlet, docente } = await networkHelpers.loadFixture(gauntletFixture);
      const secondo = await ethers.deployContract("LivelloFinto", [await gauntlet.getAddress()]);
      const indirizzo = await secondo.getAddress();
      const dalDocente = gauntlet.connect(docente);

      expect(await dalDocente.registraLivello.staticCall(indirizzo)).to.equal(1n);
      await expect(dalDocente.registraLivello(indirizzo))
        .to.emit(gauntlet, "LivelloRegistrato")
        .withArgs(1n, indirizzo, "Livello finto");

      const livello = await gauntlet.livelli(1n);
      expect(livello.fabbrica).to.equal(indirizzo);
      expect(livello.attivo).to.equal(true);
      expect(await gauntlet.numeroLivelli()).to.equal(2n);
    });

    it("registraLivello: chi non ha DOCENTE riceve AccessControlUnauthorizedAccount", async function () {
      const { gauntlet, livelloFinto, DOCENTE, studente } = await networkHelpers.loadFixture(gauntletFixture);

      await expect(gauntlet.connect(studente).registraLivello(await livelloFinto.getAddress()))
        .to.be.revertedWithCustomError(gauntlet, "AccessControlUnauthorizedAccount")
        .withArgs(studente.address, DOCENTE);
      expect(await gauntlet.numeroLivelli()).to.equal(1n);
    });

    it("impostaAttivo: il docente disattiva e riattiva un livello, con evento LivelloAttivato", async function () {
      const { gauntlet, docente } = await networkHelpers.loadFixture(gauntletFixture);
      const dalDocente = gauntlet.connect(docente);

      await expect(dalDocente.impostaAttivo(0, false)).to.emit(gauntlet, "LivelloAttivato").withArgs(0n, false);
      expect((await gauntlet.livelli(0n)).attivo).to.equal(false);

      await expect(dalDocente.impostaAttivo(0, true)).to.emit(gauntlet, "LivelloAttivato").withArgs(0n, true);
      expect((await gauntlet.livelli(0n)).attivo).to.equal(true);
    });

    it("impostaAttivo: chi non ha DOCENTE riceve AccessControlUnauthorizedAccount", async function () {
      const { gauntlet, DOCENTE, altro } = await networkHelpers.loadFixture(gauntletFixture);

      await expect(gauntlet.connect(altro).impostaAttivo(0, false))
        .to.be.revertedWithCustomError(gauntlet, "AccessControlUnauthorizedAccount")
        .withArgs(altro.address, DOCENTE);
    });

    it("impostaAttivo su un id inesistente fa revert con LivelloInesistente", async function () {
      const { gauntlet, docente } = await networkHelpers.loadFixture(gauntletFixture);

      await expect(gauntlet.connect(docente).impostaAttivo(1, true)).to.be.revertedWithCustomError(
        gauntlet,
        "LivelloInesistente",
      );
    });
  });

  describe("creaIstanza", function () {
    it("su un livello inesistente fa revert con LivelloInesistente", async function () {
      const { gauntlet, costo, studente } = await networkHelpers.loadFixture(gauntletFixture);

      await expect(gauntlet.connect(studente).creaIstanza(1, { value: costo })).to.be.revertedWithCustomError(
        gauntlet,
        "LivelloInesistente",
      );
    });

    it("su un livello disattivato fa revert con LivelloNonAttivo", async function () {
      const { gauntlet, costo, docente, studente } = await networkHelpers.loadFixture(gauntletFixture);
      await gauntlet.connect(docente).impostaAttivo(0, false);

      await expect(gauntlet.connect(studente).creaIstanza(0, { value: costo })).to.be.revertedWithCustomError(
        gauntlet,
        "LivelloNonAttivo",
      );
    });

    it("registra lo studente, emette IstanzaCreata e lascia gli ETH alla fabbrica", async function () {
      const { gauntlet, livelloFinto, costo, studente } = await networkHelpers.loadFixture(gauntletFixture);
      const daStudente = gauntlet.connect(studente);

      const indirizzo = await daStudente.creaIstanza.staticCall(0, { value: costo });
      await expect(daStudente.creaIstanza(0, { value: costo }))
        .to.emit(gauntlet, "IstanzaCreata")
        .withArgs(studente.address, 0n, indirizzo);

      const dati = await gauntlet.istanze(indirizzo);
      expect(dati.studente).to.equal(studente.address);
      expect(dati.idLivello).to.equal(0n);
      expect(dati.consegnata).to.equal(false);

      expect(await ethers.provider.getBalance(await livelloFinto.getAddress())).to.equal(costo);
      expect(await ethers.provider.getBalance(await gauntlet.getAddress())).to.equal(0n);
    });

    it("con un importo sbagliato fa revert con ImportoErrato della fabbrica", async function () {
      const { gauntlet, livelloFinto, studente } = await networkHelpers.loadFixture(gauntletFixture);

      await expect(gauntlet.connect(studente).creaIstanza(0, { value: 0n })).to.be.revertedWithCustomError(
        livelloFinto,
        "ImportoErrato",
      );
    });
  });

  describe("consegna", function () {
    it("di un indirizzo non creato da Gauntlet fa revert con IstanzaSconosciuta", async function () {
      const { gauntlet, studente } = await networkHelpers.loadFixture(gauntletFixture);
      // Istanza creata a mano, fuori da Gauntlet, e segnata come risolta: non deve valere.
      const estranea = await ethers.deployContract("IstanzaFinta");
      await estranea.imposta(true);

      await expect(gauntlet.connect(studente).consegna(await estranea.getAddress())).to.be.revertedWithCustomError(
        gauntlet,
        "IstanzaSconosciuta",
      );
    });

    it("dell'istanza di un altro fa revert con IstanzaNonTua", async function () {
      const { gauntlet, istanza, indirizzo, altro } = await networkHelpers.loadFixture(conIstanzaFixture);
      await istanza.imposta(true);

      await expect(gauntlet.connect(altro).consegna(indirizzo)).to.be.revertedWithCustomError(
        gauntlet,
        "IstanzaNonTua",
      );
    });

    it("non risolta: restituisce false, emette ConsegnaFallita e non dà punti né attestato", async function () {
      const { gauntlet, attestato, indirizzo, studente } = await networkHelpers.loadFixture(conIstanzaFixture);
      const daStudente = gauntlet.connect(studente);

      expect(await daStudente.consegna.staticCall(indirizzo)).to.equal(false);
      await expect(daStudente.consegna(indirizzo))
        .to.emit(gauntlet, "ConsegnaFallita")
        .withArgs(studente.address, 0n, indirizzo);

      expect(await gauntlet.punteggio(studente.address)).to.equal(0n);
      expect(await gauntlet.risolto(studente.address, 0)).to.equal(false);
      expect(await attestato.balanceOf(studente.address)).to.equal(0n);
      expect((await gauntlet.istanze(indirizzo)).consegnata).to.equal(false);
    });

    it("dopo una consegna fallita lo studente può riprovare con la stessa istanza", async function () {
      const { gauntlet, istanza, indirizzo, studente } = await networkHelpers.loadFixture(conIstanzaFixture);
      const daStudente = gauntlet.connect(studente);
      await daStudente.consegna(indirizzo);
      await istanza.imposta(true);

      await expect(daStudente.consegna(indirizzo))
        .to.emit(gauntlet, "ConsegnaRiuscita")
        .withArgs(studente.address, 0n, indirizzo, 100n);
    });

    it("risolta: restituisce true, emette ConsegnaRiuscita con 100 punti e conia l'attestato", async function () {
      const { gauntlet, attestato, istanza, indirizzo, studente } =
        await networkHelpers.loadFixture(conIstanzaFixture);
      const daStudente = gauntlet.connect(studente);
      await istanza.imposta(true);

      expect(await daStudente.consegna.staticCall(indirizzo)).to.equal(true);
      await expect(daStudente.consegna(indirizzo))
        .to.emit(gauntlet, "ConsegnaRiuscita")
        .withArgs(studente.address, 0n, indirizzo, 100n);

      expect(await gauntlet.punteggio(studente.address)).to.equal(100n);
      expect(await gauntlet.risolto(studente.address, 0)).to.equal(true);
      expect((await gauntlet.istanze(indirizzo)).consegnata).to.equal(true);
      expect(await attestato.attestatoDi(studente.address, 0)).to.equal(1n);
      expect(await attestato.ownerOf(1n)).to.equal(studente.address);
    });

    it("la seconda consegna della stessa istanza fa revert con IstanzaGiaConsegnata", async function () {
      const { gauntlet, istanza, indirizzo, studente } = await networkHelpers.loadFixture(conIstanzaFixture);
      const daStudente = gauntlet.connect(studente);
      await istanza.imposta(true);
      await daStudente.consegna(indirizzo);

      await expect(daStudente.consegna(indirizzo)).to.be.revertedWithCustomError(gauntlet, "IstanzaGiaConsegnata");
    });

    it("una seconda istanza dello stesso livello risolta non dà punti né attestato in più", async function () {
      const { gauntlet, attestato, istanza, indirizzo, costo, studente } =
        await networkHelpers.loadFixture(conIstanzaFixture);
      const daStudente = gauntlet.connect(studente);
      await istanza.imposta(true);
      await daStudente.consegna(indirizzo);

      const indirizzo2 = await daStudente.creaIstanza.staticCall(0, { value: costo });
      await daStudente.creaIstanza(0, { value: costo });
      const istanza2 = await ethers.getContractAt("IstanzaFinta", indirizzo2);
      await istanza2.imposta(true);

      await expect(daStudente.consegna(indirizzo2))
        .to.emit(gauntlet, "ConsegnaRiuscita")
        .withArgs(studente.address, 0n, indirizzo2, 0n);

      expect(await gauntlet.punteggio(studente.address)).to.equal(100n);
      expect(await attestato.balanceOf(studente.address)).to.equal(1n);
    });
  });

  describe("pausa", function () {
    it("pausa e riprendi: chi non ha DOCENTE riceve AccessControlUnauthorizedAccount", async function () {
      const { gauntlet, DOCENTE, docente, altro } = await networkHelpers.loadFixture(gauntletFixture);

      await expect(gauntlet.connect(altro).pausa())
        .to.be.revertedWithCustomError(gauntlet, "AccessControlUnauthorizedAccount")
        .withArgs(altro.address, DOCENTE);

      await gauntlet.connect(docente).pausa();
      await expect(gauntlet.connect(altro).riprendi())
        .to.be.revertedWithCustomError(gauntlet, "AccessControlUnauthorizedAccount")
        .withArgs(altro.address, DOCENTE);
    });

    it("la pausa blocca creaIstanza e consegna con EnforcedPause", async function () {
      const { gauntlet, istanza, indirizzo, costo, docente, studente } =
        await networkHelpers.loadFixture(conIstanzaFixture);
      const daStudente = gauntlet.connect(studente);
      await istanza.imposta(true);
      await gauntlet.connect(docente).pausa();

      await expect(daStudente.creaIstanza(0, { value: costo })).to.be.revertedWithCustomError(
        gauntlet,
        "EnforcedPause",
      );
      await expect(daStudente.consegna(indirizzo)).to.be.revertedWithCustomError(gauntlet, "EnforcedPause");
    });

    it("riprendi riabilita creaIstanza e consegna", async function () {
      const { gauntlet, istanza, indirizzo, costo, docente, studente } =
        await networkHelpers.loadFixture(conIstanzaFixture);
      const daStudente = gauntlet.connect(studente);
      await istanza.imposta(true);
      await gauntlet.connect(docente).pausa();
      await gauntlet.connect(docente).riprendi();

      await expect(daStudente.creaIstanza(0, { value: costo })).to.emit(gauntlet, "IstanzaCreata");
      await expect(daStudente.consegna(indirizzo))
        .to.emit(gauntlet, "ConsegnaRiuscita")
        .withArgs(studente.address, 0n, indirizzo, 100n);
    });
  });
});
