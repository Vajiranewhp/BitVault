# BitVault

A Bitcoin-native DeFi prize savings protocol built on OP_NET Layer 1.

Users deposit BTC directly on Bitcoin L1, earn a fixed **7.20% APY**, and automatically enter daily prize draws. No wrapping, no bridges, no EVM — pure Bitcoin.

The project also includes **PricePredictor**, a BTC price prediction game where players bet on the last two digits of the BTC/USD price at midnight UTC.

---

## Features

- **BitVault** — deposit BTC to earn yield and win prizes
  - 7.20% APY paid from protocol fees
  - Daily prize draw from accumulated withdrawal fees (0.10% per withdrawal)
  - Withdraw any time, no lock-up periods
  - Non-custodial: funds secured by Bitcoin L1 consensus

- **PricePredictor** — bet on the last two digits of BTC price
  - 10,000 sats per square (0.0001 BTC)
  - Up to 100 squares per transaction
  - Prize pool split equally among all winners on the correct square

---

## Tech Stack

| Layer | Technology |
|---|---|
| Smart Contracts | AssemblyScript compiled to WASM32, deployed on OP_NET |
| Bitcoin L1 | OP_NET Layer 1 (no EVM, no bridges) |
| Wallet | OP_Wallet (`window.opnet`) |
| Frontend | React 18 + Vite + Tailwind CSS 3 |
| RPC | OP_NET JSON-RPC 2.0 (`btc_call`, `btc_getBalance`) |

---

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
# Edit .env and add your deployed contract addresses
```

### 3. Start the dev server

```bash
npm run dev
# → http://localhost:5174
```

### 4. Build for production

```bash
npm run build
```

---

## Contract Development

```bash
cd contracts
npm install

# Build BitVault
npm run build

# Build PricePredictor
npm run build:predictor
```

Compiled WASM files are written to `contracts/build/`. Deploy them via the **OP_Wallet** browser extension (Deploy Contract section) — no CLI tool required.

---

## Deployed Contracts (OP_NET Testnet)

| Contract | Address |
|---|---|
| BitVault | `opt1sqr53svaxz3cjksyfhf39fp0mm7d8f55wmsctkd5n` |
| PricePredictor | `opt1sqzsxn2gtah8mr0sjx3mmyr4xm9lvht3cyuuegz5m` |

---

## Project Structure

```
src/
  components/     React UI components
  hooks/          useOPWallet, useContractData
  lib/            bitvault.js, predictor.js, opnet-rpc.js
contracts/
  assembly/       AssemblyScript contract source
  build/          Compiled WASM (git-ignored, build locally)
  patch-wasm.mjs  Post-build env.abort patcher
```

---

## License

MIT
