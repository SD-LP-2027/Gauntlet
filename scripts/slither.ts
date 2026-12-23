// Installazione degli strumenti (una volta sola, uguale su Windows e su Linux):
//   pipx install slither-analyzer==0.11.6
//   pipx install solc-select
//   solc-select install 0.8.28
//   solc-select use 0.8.28
//   slither --version   (0.11.6)   ·   solc --version   (0.8.28)
// Su Windows pipx mette i comandi in %USERPROFILE%\.local\bin: se slither non si trova,
// lancia pipx ensurepath e riapri il terminale.

import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Analisi statica: lancia Slither su ogni contratto di contracts/ e ne salva l'output.
 *
 * I contratti si analizzano uno per uno perché Slither 0.11.6 non legge i progetti Hardhat 3 in
 * automatico: gli si dice di usare direttamente solc e dove trovare i contratti di OpenZeppelin.
 *
 * L'output di ogni contratto finisce in docs/slither/<nome del contratto>.txt. Alla fine c'è una
 * tabella con il numero di avvisi; lo script esce con codice 1 se almeno un'analisi è fallita.
 *
 * Si lancia con: npm run slither
 */

// I percorsi partono da questo file, non dalla cartella da cui si lancia il comando.
const radice = fileURLToPath(new URL("..", import.meta.url));
const cartellaOutput = join(radice, "docs", "slither");
mkdirSync(cartellaOutput, { recursive: true });

// Percorsi relativi alla radice, con "/" anche su Windows.
const contratti = readdirSync(join(radice, "contracts"), { recursive: true, encoding: "utf8" })
  .filter((percorso) => percorso.endsWith(".sol"))
  .map((percorso) => `contracts/${percorso.replaceAll("\\", "/")}`)
  .sort();

const riepilogo: { file: string; avvisi: number | string; esito: string }[] = [];

for (const contratto of contratti) {
  console.log(`Analizzo ${contratto}...`);
  const output = analizza(contratto);
  writeFileSync(join(cartellaOutput, `${basename(contratto, ".sol")}.txt`), output);

  // Riga finale di Slither: "INFO:Slither:<file> analyzed (...), N result(s) found".
  const analizzato = output
    .split("\n")
    .some((riga) => riga.startsWith("INFO:Slither:") && riga.includes("analyzed"));
  const avvisi = output.match(/(\d+) result\(s\) found/);
  riepilogo.push({
    file: contratto,
    avvisi: avvisi ? Number(avvisi[1]) : "-",
    esito: analizzato ? "analizzato" : "fallito",
  });
}

console.table(riepilogo);

const falliti = riepilogo.filter((riga) => riga.esito === "fallito").length;
if (falliti > 0) {
  console.error(`Analisi fallite: ${falliti}. Il motivo è nei file corrispondenti in docs/slither/.`);
  process.exitCode = 1;
}

// Lancia Slither su un contratto e restituisce l'output pronto da salvare.
function analizza(contratto: string): string {
  // Senza shell e con gli argomenti in un array non ci sono virgolette da gestire: il comando è lo
  // stesso su Windows e su Linux.
  const esecuzione = spawnSync(
    "slither",
    [
      contratto,
      "--compile-force-framework",
      "solc",
      "--solc-remaps",
      "@openzeppelin/=node_modules/@openzeppelin/",
      "--filter-paths",
      "node_modules",
      "--disable-color",
    ],
    { cwd: radice, encoding: "utf8" },
  );

  // Qui error indica che il comando non è partito. Un codice di uscita diverso da 0, invece, non è
  // un errore: Slither esce con 255 quando trova avvisi.
  if (esecuzione.error) {
    if ("code" in esecuzione.error && esecuzione.error.code === "ENOENT") {
      throw new Error(
        "Slither non è installato o non è nel PATH: segui i comandi di installazione in testa a scripts/slither.ts.",
      );
    }
    throw esecuzione.error;
  }

  // Slither scrive gli avvisi su stderr. Le righe che finiscono con "' running" sono i comandi di
  // solc: si tolgono perché contengono il percorso della cartella sul computer di chi lancia.
  const righe = (esecuzione.stdout + esecuzione.stderr)
    .split(/\r?\n/)
    .filter((riga) => !riga.endsWith("' running"));
  return righe.join("\n").trim() + "\n";
}
