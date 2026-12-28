import hardhatToolboxMochaEthersPlugin from "@nomicfoundation/hardhat-toolbox-mocha-ethers";
import { defineConfig } from "hardhat/config";

export default defineConfig({
  plugins: [hardhatToolboxMochaEthersPlugin],
  solidity: {
    profiles: {
      default: {
        version: "0.8.28",
      },
      production: {
        version: "0.8.28",
        settings: {
          optimizer: {
            enabled: true,
            runs: 200,
          },
        },
      },
    },
  },
  networks: {
    // Rete usata da npx hardhat node. Oltre all'automine produce un blocco ogni 2 secondi, come una
    // rete vera (più lenta): serve all'attesa di TagliaSicura (ATTESA_MINIMA blocchi tra impegna e
    // rivela) quando si gioca dal browser e nessun altro invia transazioni. I test non la usano.
    node: {
      type: "edr-simulated",
      chainType: "l1",
      mining: {
        auto: true,
        interval: 2000,
      },
    },
    localhost: {
      type: "http",
      chainType: "l1",
      url: "http://127.0.0.1:8545",
    },
  },
});
