import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.create();

describe("Lotteria", function () {
  // Gauntlet non è ancora su main: il primo account di Hardhat fa la parte di Gauntlet.
  async function lotteriaFixture() {
    const [fintoGauntlet, studente, altro] = await ethers.getSigners();
    const fabbrica = await ethers.deployContract("FabbricaLotteria", [fintoGauntlet.address]);
    const COSTO_ISTANZA = await fabbrica.COSTO_ISTANZA();

    // staticCall simula la chiamata e restituisce l'indirizzo che avrà l'istanza; poi la si crea davvero.
    const daGauntlet = fabbrica.connect(fintoGauntlet);
    const indirizzo = await daGauntlet.creaIstanza.staticCall(studente.address, { value: COSTO_ISTANZA });
    await daGauntlet.creaIstanza(studente.address, { value: COSTO_ISTANZA });
    const lotteria = await ethers.getContractAt("Lotteria", indirizzo);
    const PUNTATA = await lotteria.PUNTATA();

    return { fabbrica, lotteria, indirizzo, COSTO_ISTANZA, PUNTATA, fintoGauntlet, studente, altro };
  }

  // Una LotteriaCorretta con lo stesso montepremi di un'istanza (0.001 ether).
  async function correttaFixture() {
    const [, giocatore] = await ethers.getSigners();
    const corretta = await ethers.deployContract("LotteriaCorretta", [], { value: ethers.parseEther("0.001") });
    const PUNTATA = await corretta.PUNTATA();
    return { corretta, PUNTATA, giocatore };
  }

  describe("FabbricaLotteria", function () {
    it("creaIstanza crea una Lotteria con COSTO_ISTANZA come montepremi ed emette IstanzaGenerata", async function () {
      const { fabbrica, COSTO_ISTANZA, fintoGauntlet, altro } = await networkHelpers.loadFixture(lotteriaFixture);
      const daGauntlet = fabbrica.connect(fintoGauntlet);
      const nuova = await daGauntlet.creaIstanza.staticCall(altro.address, { value: COSTO_ISTANZA });

      await expect(daGauntlet.creaIstanza(altro.address, { value: COSTO_ISTANZA }))
        .to.emit(fabbrica, "IstanzaGenerata")
        .withArgs(altro.address, nuova);
      expect(await ethers.provider.getBalance(nuova)).to.equal(COSTO_ISTANZA);
    });

    it("creaIstanza da chi non è Gauntlet fa revert SoloGauntlet", async function () {
      const { fabbrica, COSTO_ISTANZA, studente, altro } = await networkHelpers.loadFixture(lotteriaFixture);

      await expect(
        fabbrica.connect(studente).creaIstanza(studente.address, { value: COSTO_ISTANZA }),
      ).to.be.revertedWithCustomError(fabbrica, "SoloGauntlet");
      await expect(
        fabbrica.connect(altro).creaIstanza(studente.address, { value: COSTO_ISTANZA }),
      ).to.be.revertedWithCustomError(fabbrica, "SoloGauntlet");
    });

    it("creaIstanza con un importo diverso da COSTO_ISTANZA fa revert ImportoErrato", async function () {
      const { fabbrica, COSTO_ISTANZA, fintoGauntlet, studente } = await networkHelpers.loadFixture(lotteriaFixture);
      const daGauntlet = fabbrica.connect(fintoGauntlet);

      await expect(daGauntlet.creaIstanza(studente.address, { value: COSTO_ISTANZA - 1n })).to.be.revertedWithCustomError(
        fabbrica,
        "ImportoErrato",
      );
      await expect(daGauntlet.creaIstanza(studente.address)).to.be.revertedWithCustomError(fabbrica, "ImportoErrato");
    });

    it("nome è \"La Lotteria\" e punti è 100", async function () {
      const { fabbrica } = await networkHelpers.loadFixture(lotteriaFixture);

      expect(await fabbrica.nome()).to.equal("La Lotteria");
      expect(await fabbrica.punti()).to.equal(100n);
    });
  });

  describe("attacco con LadroLotteria", function () {
    it("LadroLotteria vince al primo tentativo e il saldo dell'istanza va a 0", async function () {
      const { indirizzo, COSTO_ISTANZA, PUNTATA, studente } = await networkHelpers.loadFixture(lotteriaFixture);
      const ladro = await ethers.deployContract("LadroLotteria");

      // Una sola chiamata: il ladro calcola il numero e gioca nella stessa transazione.
      await ladro.connect(studente).attacca(indirizzo, { value: PUNTATA });

      expect(await ethers.provider.getBalance(indirizzo)).to.equal(0n);
      // Il ladro ha il montepremi più la sua puntata.
      expect(await ethers.provider.getBalance(await ladro.getAddress())).to.equal(COSTO_ISTANZA + PUNTATA);
    });

    it("verifica passa da false a true dopo l'attacco", async function () {
      const { fabbrica, indirizzo, PUNTATA, studente } = await networkHelpers.loadFixture(lotteriaFixture);
      const ladro = await ethers.deployContract("LadroLotteria");

      expect(await fabbrica.verifica(indirizzo, studente.address)).to.equal(false);
      await ladro.connect(studente).attacca(indirizzo, { value: PUNTATA });
      expect(await fabbrica.verifica(indirizzo, studente.address)).to.equal(true);
    });
  });

  describe("LotteriaCorretta", function () {
    it("il trucco non paga nulla: riscuotere al blocco dopo la giocata fa revert GiocataScaduta", async function () {
      const { corretta, PUNTATA, giocatore } = await networkHelpers.loadFixture(correttaFixture);
      const daGiocatore = corretta.connect(giocatore);
      const indirizzo = await corretta.getAddress();

      await daGiocatore.gioca(42n, { value: PUNTATA });
      const saldoPrima = await ethers.provider.getBalance(indirizzo);

      // Con l'automine ogni transazione è un blocco: riscuoti finisce nel blocco + 1, prima di blocco + 2.
      // Nella stessa transazione della giocata si sarebbe ancora al blocco della giocata: stesso controllo.
      await expect(daGiocatore.riscuoti()).to.be.revertedWithCustomError(corretta, "GiocataScaduta");
      expect(await ethers.provider.getBalance(indirizzo)).to.equal(saldoPrima);
    });

    it("un giocatore onesto riscuote dopo 2 blocchi: emette Estrazione e la giocata viene cancellata", async function () {
      const { corretta, PUNTATA, giocatore } = await networkHelpers.loadFixture(correttaFixture);
      const daGiocatore = corretta.connect(giocatore);

      const ricevuta = await (await daGiocatore.gioca(42n, { value: PUNTATA })).wait();
      const blocco = ricevuta!.blockNumber;
      await networkHelpers.mine(1);

      // Ora il blocco + 1 esiste e il suo hash si può leggere: lo stesso calcolo di riscuoti.
      // Il test non dipende dalla vincita: controlla solo che il numero estratto sia quello atteso.
      const hashBlocco = (await ethers.provider.getBlock(blocco + 1))!.hash!;
      const estratto = BigInt(ethers.solidityPackedKeccak256(["bytes32", "address"], [hashBlocco, giocatore.address])) % 100n;

      // riscuoti finisce nel blocco + 2, il primo consentito.
      await expect(daGiocatore.riscuoti())
        .to.emit(corretta, "Estrazione")
        .withArgs(giocatore.address, 42n, estratto);

      const giocata = await corretta.giocate(giocatore.address);
      expect(giocata.numero).to.equal(0n);
      expect(giocata.blocco).to.equal(0n);
    });

    it("riscuotere dopo 256 blocchi fa revert GiocataScaduta", async function () {
      const { corretta, PUNTATA, giocatore } = await networkHelpers.loadFixture(correttaFixture);
      const daGiocatore = corretta.connect(giocatore);

      await daGiocatore.gioca(42n, { value: PUNTATA });
      // Dopo 256 blocchi minati riscuoti finisce nel blocco + 257, oltre la finestra.
      await networkHelpers.mine(256);

      await expect(daGiocatore.riscuoti()).to.be.revertedWithCustomError(corretta, "GiocataScaduta");
    });

    it("gioca con un importo diverso da PUNTATA fa revert PuntataErrata", async function () {
      const { corretta, PUNTATA, giocatore } = await networkHelpers.loadFixture(correttaFixture);

      await expect(corretta.connect(giocatore).gioca(42n, { value: PUNTATA - 1n })).to.be.revertedWithCustomError(
        corretta,
        "PuntataErrata",
      );
    });

    it("riscuoti senza una giocata salvata fa revert NessunaGiocata", async function () {
      const { corretta, giocatore } = await networkHelpers.loadFixture(correttaFixture);

      await expect(corretta.connect(giocatore).riscuoti()).to.be.revertedWithCustomError(corretta, "NessunaGiocata");
    });
  });
});
