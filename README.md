# Gauntlet

**Gauntlet è una palestra on-chain per imparare a bucare (e riparare) gli smart contract.** Il docente pubblica sfide, cioè contratti volutamente vulnerabili. Ogni studente riceve una propria copia (istanza) da attaccare. Quando pensa di aver vinto, consegna l'istanza: lo smart contract Gauntlet chiede al livello se l'attacco è riuscito e, in caso positivo, assegna punti e un attestato non trasferibile (ERC-721 soulbound). Una taglia con un bot di front-running mostra dal vivo l'attacco e la difesa con commit-reveal.

Progetto per l'esame di Sicurezza dei Dati di Lorenzo Lucio Ruocco e Pietro Coticella. Tutto gira su una rete locale Hardhat.

## Requisiti

- Node.js 22
- Git

## Installazione

```
npm ci
```

## Test

```
npx hardhat test
```

Il README completo (avvio di nodo, deploy, backend, frontend, MetaMask, demo e Slither) arriva più avanti.

## Come si lavora

Vedi [CONTRIBUTING.md](CONTRIBUTING.md).
