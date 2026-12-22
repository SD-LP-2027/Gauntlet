import { expect } from "chai";
import { network } from "hardhat";

import { leggiParolaSegreta } from "../../scripts/laboratorio/leggi-storage.js";

const { ethers, networkHelpers } = await network.create();

const PREMIO = ethers.parseEther("1");

describe("Taglia e Cassaforte", function () {
  // Account della sezione 11 di docs/interfacce.md: n. 0 docente, n. 1 studente, n. 9 bot.
  async function tagliaFixture() {
    const account = await ethers.getSigners();
    const [docente, studente] = account;
    const bot = account[9];

    const parola = ethers.encodeBytes32String("apriti sesamo");
    const cassaforte = await ethers.deployContract("Cassaforte", [parola], docente);
    const ingenua = await ethers.deployContract("TagliaIngenua", [cassaforte], { value: PREMIO });
    const sicura = await ethers.deployContract("TagliaSicura", [cassaforte], { value: PREMIO });

    // Impegno dello studente: hash di parola, sale e indirizzo, calcolato fuori dalla catena.
    const sale = ethers.id("sale dello studente");
    const impegnoStudente = ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ["bytes32", "bytes32", "address"],
        [parola, sale, studente.address],
      ),
    );
    return { docente, studente, bot, parola, cassaforte, ingenua, sicura, sale, impegnoStudente };
  }

  describe("Cassaforte", function () {
    it("la parola letta dallo storage apre la Cassaforte, una parola diversa no", async function () {
      const { parola, cassaforte } = await networkHelpers.loadFixture(tagliaFixture);

      const letta = await leggiParolaSegreta(ethers, await cassaforte.getAddress());

      expect(letta).to.equal(parola);
      expect(await cassaforte.eGiusta(letta)).to.equal(true);
      expect(await cassaforte.eGiusta(ethers.encodeBytes32String("parola sbagliata"))).to.equal(false);
    });
  });

  describe("TagliaIngenua", function () {
    it("una risposta sbagliata fa revert con RispostaSbagliata", async function () {
      const { studente, ingenua } = await networkHelpers.loadFixture(tagliaFixture);

      await expect(
        ingenua.connect(studente).rispondi(ethers.encodeBytes32String("parola sbagliata")),
      ).to.be.revertedWithCustomError(ingenua, "RispostaSbagliata");
    });

    it("il primo che risponde giusto diventa vincitore e può ritirare 1 ether", async function () {
      const { studente, parola, ingenua } = await networkHelpers.loadFixture(tagliaFixture);

      await expect(ingenua.connect(studente).rispondi(parola))
        .to.emit(ingenua, "TagliaVinta")
        .withArgs(studente.address, PREMIO);

      expect(await ingenua.vincitore()).to.equal(studente.address);
      expect(await ingenua.daRitirare(studente.address)).to.equal(PREMIO);
    });

    it("chi risponde giusto dopo il vincitore (il bot) riceve TagliaGiaVinta", async function () {
      const { studente, bot, parola, ingenua } = await networkHelpers.loadFixture(tagliaFixture);
      await ingenua.connect(studente).rispondi(parola);

      await expect(ingenua.connect(bot).rispondi(parola)).to.be.revertedWithCustomError(
        ingenua,
        "TagliaGiaVinta",
      );
    });
  });

  describe("TagliaSicura", function () {
    it("rivela nello stesso blocco dell'impegno fa revert con RivelazioneTroppoPresto", async function () {
      const { studente, parola, sicura, sale, impegnoStudente } = await networkHelpers.loadFixture(tagliaFixture);

      // Senza automine le transazioni restano in attesa: impegna e rivela finiscono nello stesso blocco.
      await ethers.provider.send("evm_setAutomine", [false]);
      try {
        await sicura.connect(studente).impegna(impegnoStudente);
        // "pending" simula rivela nel blocco in attesa, che contiene già impegna.
        await expect(
          sicura.connect(studente).rivela.staticCall(parola, sale, { blockTag: "pending" }),
        ).to.be.revertedWithCustomError(sicura, "RivelazioneTroppoPresto");
        await networkHelpers.mine();
      } finally {
        await ethers.provider.send("evm_setAutomine", [true]);
      }
    });

    it("il bot che copia impegno e rivelazione dello studente riceve ImpegnoNonValido", async function () {
      const { studente, bot, parola, sicura, sale, impegnoStudente } =
        await networkHelpers.loadFixture(tagliaFixture);
      await sicura.connect(studente).impegna(impegnoStudente);

      // Il bot copia l'hash dallo storage o dalla transazione dello studente...
      await sicura.connect(bot).impegna(impegnoStudente);
      // ...e poi la parola e il sale dalla rivelazione: l'hash però contiene msg.sender.
      await expect(sicura.connect(bot).rivela(parola, sale)).to.be.revertedWithCustomError(
        sicura,
        "ImpegnoNonValido",
      );
      expect(await sicura.vincitore()).to.equal(ethers.ZeroAddress);
    });

    it("rivela senza un impegno fa revert con ImpegnoNonValido", async function () {
      const { studente, parola, sicura, sale } = await networkHelpers.loadFixture(tagliaFixture);

      await expect(sicura.connect(studente).rivela(parola, sale)).to.be.revertedWithCustomError(
        sicura,
        "ImpegnoNonValido",
      );
    });

    it("una parola sbagliata con un impegno coerente fa revert con RispostaSbagliata", async function () {
      const { studente, sicura, sale } = await networkHelpers.loadFixture(tagliaFixture);
      const sbagliata = ethers.encodeBytes32String("parola sbagliata");
      const impegno = ethers.keccak256(
        ethers.AbiCoder.defaultAbiCoder().encode(
          ["bytes32", "bytes32", "address"],
          [sbagliata, sale, studente.address],
        ),
      );
      await sicura.connect(studente).impegna(impegno);

      await expect(sicura.connect(studente).rivela(sbagliata, sale)).to.be.revertedWithCustomError(
        sicura,
        "RispostaSbagliata",
      );
    });

    it("chi impegna e rivela correttamente vince; un secondo vincitore riceve TagliaGiaVinta", async function () {
      const { studente, bot, parola, sicura, sale, impegnoStudente } =
        await networkHelpers.loadFixture(tagliaFixture);

      const tx = await sicura.connect(studente).impegna(impegnoStudente);
      const ricevuta = await tx.wait();
      await expect(tx).to.emit(sicura, "ImpegnoRegistrato").withArgs(studente.address, ricevuta!.blockNumber);
      const [hash, blocco] = await sicura.impegni(studente.address);
      expect(hash).to.equal(impegnoStudente);
      expect(blocco).to.equal(BigInt(ricevuta!.blockNumber));

      // Con l'automine rivela è nel blocco dopo quello di impegna.
      await expect(sicura.connect(studente).rivela(parola, sale))
        .to.emit(sicura, "TagliaVinta")
        .withArgs(studente.address, PREMIO);
      expect(await sicura.vincitore()).to.equal(studente.address);
      expect(await sicura.daRitirare(studente.address)).to.equal(PREMIO);

      // Il bot ha un impegno suo, coerente e con la parola giusta, ma arriva tardi.
      const saleBot = ethers.id("sale del bot");
      const impegnoBot = ethers.keccak256(
        ethers.AbiCoder.defaultAbiCoder().encode(["bytes32", "bytes32", "address"], [parola, saleBot, bot.address]),
      );
      await sicura.connect(bot).impegna(impegnoBot);
      await expect(sicura.connect(bot).rivela(parola, saleBot)).to.be.revertedWithCustomError(
        sicura,
        "TagliaGiaVinta",
      );
    });
  });

  describe("ritira", function () {
    it("TagliaIngenua: il vincitore ritira 1 ether una volta sola; chi non ha vinto non ritira", async function () {
      const { studente, bot, parola, ingenua } = await networkHelpers.loadFixture(tagliaFixture);
      await ingenua.connect(studente).rispondi(parola);

      // changeEtherBalances non conta il gas pagato da chi invia la transazione.
      await expect(ingenua.connect(studente).ritira()).to.changeEtherBalances(
        ethers,
        [studente, ingenua],
        [PREMIO, -PREMIO],
      );
      expect(await ingenua.daRitirare(studente.address)).to.equal(0n);

      await expect(ingenua.connect(studente).ritira()).to.be.revertedWithCustomError(ingenua, "NienteDaRitirare");
      await expect(ingenua.connect(bot).ritira()).to.be.revertedWithCustomError(ingenua, "NienteDaRitirare");
    });

    it("TagliaSicura: il vincitore ritira 1 ether una volta sola; chi non ha vinto non ritira", async function () {
      const { studente, bot, parola, sicura, sale, impegnoStudente } =
        await networkHelpers.loadFixture(tagliaFixture);
      await sicura.connect(studente).impegna(impegnoStudente);
      await sicura.connect(studente).rivela(parola, sale);

      await expect(sicura.connect(studente).ritira()).to.changeEtherBalances(
        ethers,
        [studente, sicura],
        [PREMIO, -PREMIO],
      );
      expect(await sicura.daRitirare(studente.address)).to.equal(0n);

      await expect(sicura.connect(studente).ritira()).to.be.revertedWithCustomError(sicura, "NienteDaRitirare");
      await expect(sicura.connect(bot).ritira()).to.be.revertedWithCustomError(sicura, "NienteDaRitirare");
    });
  });
});
