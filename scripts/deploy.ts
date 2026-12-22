import { mkdir, writeFile } from "node:fs/promises";

import { artifacts, network } from "hardhat";

import { deployContratti } from "./deploy-contratti.js";

// Si lancia con: npm run deploy:local (serve un nodo acceso con npm run node).

const { ethers, networkName } = await network.create();

// Senza --network localhost Hardhat usa una rete in memoria che sparisce alla fine dello script:
// i file conterrebbero indirizzi inesistenti.
if (networkName !== "localhost") {
  throw new Error(
    `Il deploy si fa solo sulla rete "localhost", non su "${networkName}": usa npm run deploy:local.`,
  );
}

const [docente] = await ethers.getSigners();
if ((await ethers.provider.getTransactionCount(docente.address)) !== 0) {
  console.warn(
    "Attenzione: l'account n. 0 ha già fatto transazioni, quindi gli indirizzi saranno diversi da " +
      "quelli di un nodo nuovo. Per riavere quelli standard riavvia il nodo e rilancia il deploy.",
  );
}

const contratti = await deployContratti(ethers);

// Nome di ogni contratto e indirizzo: serve per la tabella e per sapere quali ABI esportare.
const indirizzi = {
  Attestato: await contratti.attestato.getAddress(),
  Gauntlet: await contratti.gauntlet.getAddress(),
  FabbricaCaveau: await contratti.fabbricaCaveau.getAddress(),
  FabbricaLotteria: await contratti.fabbricaLotteria.getAddress(),
  FabbricaBuono: await contratti.fabbricaBuono.getAddress(),
  FabbricaSalvadanaio: await contratti.fabbricaSalvadanaio.getAddress(),
  Cassaforte: await contratti.cassaforte.getAddress(),
  TagliaIngenua: await contratti.tagliaIngenua.getAddress(),
  TagliaSicura: await contratti.tagliaSicura.getAddress(),
};

// Formato della sezione 10 di docs/interfacce.md. chainId è un bigint, che JSON non sa scrivere.
const { chainId } = await ethers.provider.getNetwork();
const datiDeploy = {
  chainId: Number(chainId),
  gauntlet: indirizzi.Gauntlet,
  attestato: indirizzi.Attestato,
  livelli: [
    {
      id: 0,
      nome: await contratti.fabbricaCaveau.nome(),
      fabbrica: indirizzi.FabbricaCaveau,
      slug: "caveau",
    },
    {
      id: 1,
      nome: await contratti.fabbricaLotteria.nome(),
      fabbrica: indirizzi.FabbricaLotteria,
      slug: "lotteria",
    },
    {
      id: 2,
      nome: await contratti.fabbricaBuono.nome(),
      fabbrica: indirizzi.FabbricaBuono,
      slug: "buono",
    },
    {
      id: 3,
      nome: await contratti.fabbricaSalvadanaio.nome(),
      fabbrica: indirizzi.FabbricaSalvadanaio,
      slug: "salvadanaio",
    },
  ],
  cassaforte: indirizzi.Cassaforte,
  tagliaIngenua: indirizzi.TagliaIngenua,
  tagliaSicura: indirizzi.TagliaSicura,
};

// I percorsi partono da questo file, non dalla cartella da cui si lancia il comando.
const cartellaDeploy = new URL("../deployments/", import.meta.url);
const cartellaContratti = new URL("../frontend/src/contratti/", import.meta.url);
const cartellaAbi = new URL("abi/", cartellaContratti);
await mkdir(cartellaDeploy, { recursive: true });
await mkdir(cartellaAbi, { recursive: true }); // crea anche frontend/src/contratti

await scriviJson(new URL("localhost.json", cartellaDeploy), datiDeploy);
await scriviJson(new URL("indirizzi.json", cartellaContratti), datiDeploy);
for (const nome of Object.keys(indirizzi)) {
  const { abi } = await artifacts.readArtifact(nome);
  await scriviJson(new URL(`${nome}.json`, cartellaAbi), abi);
}

console.table(indirizzi);

// Scrive un file JSON con rientro di 2 spazi e riga finale.
async function scriviJson(file: URL, dati: unknown): Promise<void> {
  await writeFile(file, JSON.stringify(dati, null, 2) + "\n");
}
