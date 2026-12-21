import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.create();

describe("Attestato", function () {
  // Il deployer è l'amministratore; il coniatore è un account distinto a cui il deployer dà il ruolo.
  async function attestatoFixture() {
    const [deployer, coniatore, studente, altro] = await ethers.getSigners();
    const attestato = await ethers.deployContract("Attestato");
    const CONIATORE = await attestato.CONIATORE();
    await attestato.connect(deployer).grantRole(CONIATORE, coniatore.address);
    return { attestato, CONIATORE, deployer, coniatore, studente, altro };
  }

  // Come attestatoFixture, ma lo studente ha già l'attestato del livello 3 (token 1).
  async function conAttestatoFixture() {
    const dati = await attestatoFixture();
    await dati.attestato.connect(dati.coniatore).conia(dati.studente.address, 3);
    return { ...dati, tokenId: 1n };
  }

  describe("conio", function () {
    it("chi ha CONIATORE conia: proprietario corretto, primo id 1, evento Locked", async function () {
      const { attestato, coniatore, studente } = await networkHelpers.loadFixture(attestatoFixture);

      await expect(attestato.connect(coniatore).conia(studente.address, 3))
        .to.emit(attestato, "Locked")
        .withArgs(1n);

      expect(await attestato.ownerOf(1n)).to.equal(studente.address);
      expect(await attestato.balanceOf(studente.address)).to.equal(1n);
    });

    it("chi non ha il ruolo non può coniare, deployer compreso", async function () {
      const { attestato, CONIATORE, deployer, studente, altro } =
        await networkHelpers.loadFixture(attestatoFixture);

      await expect(attestato.connect(deployer).conia(studente.address, 3))
        .to.be.revertedWithCustomError(attestato, "AccessControlUnauthorizedAccount")
        .withArgs(deployer.address, CONIATORE);

      await expect(attestato.connect(altro).conia(studente.address, 3))
        .to.be.revertedWithCustomError(attestato, "AccessControlUnauthorizedAccount")
        .withArgs(altro.address, CONIATORE);
    });

    it("rifiuta un secondo attestato per la stessa coppia studente-livello", async function () {
      const { attestato, coniatore, studente } = await networkHelpers.loadFixture(conAttestatoFixture);

      await expect(attestato.connect(coniatore).conia(studente.address, 3)).to.be.revertedWithCustomError(
        attestato,
        "AttestatoGiaPresente",
      );
    });

    it("lo stesso studente può ricevere l'attestato di un altro livello", async function () {
      const { attestato, coniatore, studente } = await networkHelpers.loadFixture(conAttestatoFixture);

      await expect(attestato.connect(coniatore).conia(studente.address, 4))
        .to.emit(attestato, "Locked")
        .withArgs(2n);
      expect(await attestato.ownerOf(2n)).to.equal(studente.address);
      expect(await attestato.balanceOf(studente.address)).to.equal(2n);
    });

    it("conia verso un contratto senza onERC721Received: il destinatario non viene chiamato", async function () {
      const { attestato, coniatore } = await networkHelpers.loadFixture(attestatoFixture);
      // Attestato stesso non implementa onERC721Received: con _safeMint il conio farebbe revert
      // con ERC721InvalidReceiver. Se riesce, vuol dire che il destinatario non è stato chiamato.
      const destinatario = await attestato.getAddress();

      await expect(attestato.connect(coniatore).conia(destinatario, 3))
        .to.emit(attestato, "Locked")
        .withArgs(1n);
      expect(await attestato.ownerOf(1n)).to.equal(destinatario);
    });
  });

  describe("blocco dei trasferimenti", function () {
    it("transferFrom e le due versioni di safeTransferFrom sono rifiutati", async function () {
      const { attestato, studente, altro, tokenId } = await networkHelpers.loadFixture(conAttestatoFixture);
      const dalProprietario = attestato.connect(studente);

      await expect(
        dalProprietario.transferFrom(studente.address, altro.address, tokenId),
      ).to.be.revertedWithCustomError(attestato, "NonTrasferibile");

      await expect(
        dalProprietario["safeTransferFrom(address,address,uint256)"](studente.address, altro.address, tokenId),
      ).to.be.revertedWithCustomError(attestato, "NonTrasferibile");

      await expect(
        dalProprietario["safeTransferFrom(address,address,uint256,bytes)"](
          studente.address,
          altro.address,
          tokenId,
          "0x",
        ),
      ).to.be.revertedWithCustomError(attestato, "NonTrasferibile");

      expect(await attestato.ownerOf(tokenId)).to.equal(studente.address);
    });

    it("approve e setApprovalForAll sono rifiutati", async function () {
      const { attestato, studente, altro, tokenId } = await networkHelpers.loadFixture(conAttestatoFixture);
      const dalProprietario = attestato.connect(studente);

      await expect(dalProprietario.approve(altro.address, tokenId)).to.be.revertedWithCustomError(
        attestato,
        "NonTrasferibile",
      );
      await expect(dalProprietario.setApprovalForAll(altro.address, true)).to.be.revertedWithCustomError(
        attestato,
        "NonTrasferibile",
      );

      expect(await attestato.ownerOf(tokenId)).to.equal(studente.address);
      expect(await attestato.getApproved(tokenId)).to.equal(ethers.ZeroAddress);
      expect(await attestato.isApprovedForAll(studente.address, altro.address)).to.equal(false);
    });
  });

  describe("lettura dello stato", function () {
    it("livelloDi e attestatoDi sono corretti, attestatoDi vale 0 se l'attestato non c'è", async function () {
      const { attestato, studente, altro, tokenId } = await networkHelpers.loadFixture(conAttestatoFixture);

      // Livello 3 (diverso da 0): livelloDi vale 0 anche per un token inesistente.
      expect(await attestato.livelloDi(tokenId)).to.equal(3n);
      expect(await attestato.livelloDi(99n)).to.equal(0n);

      expect(await attestato.attestatoDi(studente.address, 3)).to.equal(tokenId);
      expect(await attestato.attestatoDi(studente.address, 4)).to.equal(0n);
      expect(await attestato.attestatoDi(altro.address, 3)).to.equal(0n);
    });

    it("locked: true per un token esistente, ERC721NonexistentToken per uno inesistente", async function () {
      const { attestato, tokenId } = await networkHelpers.loadFixture(conAttestatoFixture);

      expect(await attestato.locked(tokenId)).to.equal(true);
      await expect(attestato.locked(99n))
        .to.be.revertedWithCustomError(attestato, "ERC721NonexistentToken")
        .withArgs(99n);
    });

    it("supportsInterface: true per ERC-721, false per 0xffffffff", async function () {
      const { attestato } = await networkHelpers.loadFixture(attestatoFixture);

      expect(await attestato.supportsInterface("0x80ac58cd")).to.equal(true);
      expect(await attestato.supportsInterface("0xffffffff")).to.equal(false);
    });
  });
});
