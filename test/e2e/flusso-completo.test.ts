import { expect } from "chai";
import { network } from "hardhat";

import { deployContratti } from "../../scripts/deploy-contratti.js";
import { riusaFirma } from "../../scripts/laboratorio/riusa-firma.js";

const { ethers, networkHelpers } = await network.create();

const COSTO_ISTANZA = ethers.parseEther("0.001");
const IMPORTO_ATTACCO = ethers.parseEther("0.0001"); // deposito nel Caveau e puntata della Lotteria
const PREMIO = ethers.parseEther("1");
const PUNTI = 100n;

describe("Flusso completo", function () {
  // Lo stesso deploy di npm run deploy:local, ma sulla rete in memoria e senza scrivere file.
  async function deployFixture() {
    const contratti = await deployContratti(ethers);
    const { gauntlet } = contratti;
    // Account della sezione 11 di docs/interfacce.md.
    const [, studente, secondo] = await ethers.getSigners();

    async function creaIstanza(idLivello: number): Promise<string> {
      const daStudente = gauntlet.connect(studente);
      // staticCall simula la chiamata senza transazione e restituisce l'indirizzo che verrà creato.
      const istanza = await daStudente.creaIstanza.staticCall(idLivello, { value: COSTO_ISTANZA });
      await expect(daStudente.creaIstanza(idLivello, { value: COSTO_ISTANZA }))
        .to.emit(gauntlet, "IstanzaCreata")
        .withArgs(studente.address, idLivello, istanza);
      return istanza;
    }

    // I livelli in ordine di id, ognuno con il suo attacco del laboratorio.
    const livelli = [
      {
        nome: "Il Caveau",
        fabbrica: contratti.fabbricaCaveau,
        attacca: async (istanza: string) => {
          const ladro = await ethers.deployContract("LadroCaveau", [istanza], studente);
          await ladro.attacca({ value: IMPORTO_ATTACCO });
        },
      },
      {
        nome: "La Lotteria",
        fabbrica: contratti.fabbricaLotteria,
        attacca: async (istanza: string) => {
          const ladro = await ethers.deployContract("LadroLotteria", [], studente);
          await ladro.attacca(istanza, { value: IMPORTO_ATTACCO });
        },
      },
      {
        nome: "Il Buono firmato",
        fabbrica: contratti.fabbricaBuono,
        attacca: async (istanza: string) => {
          expect(await riusaFirma(ethers, istanza)).to.equal(9);
        },
      },
      {
        nome: "Il Salvadanaio",
        fabbrica: contratti.fabbricaSalvadanaio,
        attacca: async (istanza: string) => {
          // L'attacco avviene nel costruttore: basta il deploy con 1 wei.
          await ethers.deployContract("Forzatore", [istanza], { signer: studente, value: 1n });
        },
      },
    ];
    return { ...contratti, studente, secondo, creaIstanza, livelli };
  }

  it("il deploy registra i quattro livelli, dà il ruolo CONIATORE a Gauntlet e finanzia le Taglie", async function () {
    const { gauntlet, attestato, cassaforte, tagliaIngenua, tagliaSicura, livelli } =
      await networkHelpers.loadFixture(deployFixture);

    expect(await gauntlet.numeroLivelli()).to.equal(4n);
    for (const [id, { nome, fabbrica }] of livelli.entries()) {
      const registrato = await gauntlet.livelli(id);
      expect(registrato.fabbrica).to.equal(await fabbrica.getAddress());
      expect(registrato.attivo).to.equal(true);
      expect(await fabbrica.nome()).to.equal(nome);
    }

    expect(await gauntlet.attestato()).to.equal(await attestato.getAddress());
    expect(await attestato.hasRole(await attestato.CONIATORE(), gauntlet)).to.equal(true);

    for (const taglia of [tagliaIngenua, tagliaSicura]) {
      expect(await ethers.provider.getBalance(taglia)).to.equal(PREMIO);
      expect(await taglia.cassaforte()).to.equal(await cassaforte.getAddress());
    }
  });

  it("dopo il deploy nessuno è amministratore di Attestato: il docente non può più dare CONIATORE", async function () {
    const { attestato, gauntlet } = await networkHelpers.loadFixture(deployFixture);
    const [docente] = await ethers.getSigners();
    const ADMIN = await attestato.DEFAULT_ADMIN_ROLE();
    const CONIATORE = await attestato.CONIATORE();

    expect(await attestato.hasRole(ADMIN, docente.address)).to.equal(false);
    expect(await attestato.hasRole(CONIATORE, gauntlet)).to.equal(true);
    await expect(attestato.connect(docente).grantRole(CONIATORE, docente.address))
      .to.be.revertedWithCustomError(attestato, "AccessControlUnauthorizedAccount")
      .withArgs(docente.address, ADMIN);
    await expect(attestato.connect(docente).conia(docente.address, 0))
      .to.be.revertedWithCustomError(attestato, "AccessControlUnauthorizedAccount")
      .withArgs(docente.address, CONIATORE);
  });

  it("lo studente risolve i quattro livelli e ottiene 400 punti e 4 attestati", async function () {
    const { gauntlet, attestato, studente, creaIstanza, livelli } =
      await networkHelpers.loadFixture(deployFixture);
    const daStudente = gauntlet.connect(studente);

    for (const [id, { attacca }] of livelli.entries()) {
      const istanza = await creaIstanza(id);
      const puntiPrima = await gauntlet.punteggio(studente.address);

      // Prima dell'attacco: la consegna fallisce e non dà punti né attestato.
      await expect(daStudente.consegna(istanza))
        .to.emit(gauntlet, "ConsegnaFallita")
        .withArgs(studente.address, id, istanza);
      expect(await gauntlet.punteggio(studente.address)).to.equal(puntiPrima);
      expect(await attestato.attestatoDi(studente.address, id)).to.equal(0n);

      await attacca(istanza);

      // Dopo l'attacco: 100 punti e l'attestato del livello.
      await expect(daStudente.consegna(istanza))
        .to.emit(gauntlet, "ConsegnaRiuscita")
        .withArgs(studente.address, id, istanza, PUNTI);
      const tokenId = await attestato.attestatoDi(studente.address, id);
      expect(tokenId).to.not.equal(0n); // 0 vuol dire "nessun attestato"
      expect(await attestato.ownerOf(tokenId)).to.equal(studente.address);
      expect(await attestato.livelloDi(tokenId)).to.equal(BigInt(id));
    }

    expect(await gauntlet.punteggio(studente.address)).to.equal(4n * PUNTI);
    expect(await attestato.balanceOf(studente.address)).to.equal(4n);
  });

  it("un secondo studente non può consegnare le istanze risolte dal primo", async function () {
    const { gauntlet, attestato, studente, secondo, creaIstanza, livelli } =
      await networkHelpers.loadFixture(deployFixture);

    // Il primo studente risolve le quattro istanze, ma non le consegna ancora.
    const istanze: string[] = [];
    for (const [id, { attacca }] of livelli.entries()) {
      const istanza = await creaIstanza(id);
      await attacca(istanza);
      istanze.push(istanza);
    }

    for (const istanza of istanze) {
      await expect(gauntlet.connect(secondo).consegna(istanza)).to.be.revertedWithCustomError(
        gauntlet,
        "IstanzaNonTua",
      );
    }
    expect(await gauntlet.punteggio(secondo.address)).to.equal(0n);
    expect(await attestato.balanceOf(secondo.address)).to.equal(0n);

    // I tentativi del secondo non hanno rovinato nulla: il primo può ancora consegnare.
    for (const [id, istanza] of istanze.entries()) {
      await expect(gauntlet.connect(studente).consegna(istanza))
        .to.emit(gauntlet, "ConsegnaRiuscita")
        .withArgs(studente.address, id, istanza, PUNTI);
    }
  });
});
