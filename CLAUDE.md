# BitVault — Project Constitution

Bitcoin-native DeFi prize savings protocol built on OP_NET Layer 1.

---

## Directory Structure

```
MoveSaveApp/
├── src/
│   ├── components/         React UI components
│   │   ├── ActionArea.jsx  Deposit/Withdraw UI wired to BitVault contract
│   │   └── StatsCards.jsx  TVL, Prize Pool, APY from live RPC
│   ├── hooks/
│   │   ├── useOPWallet.js  Wallet connection, signAndBroadcast, sendBitcoin
│   │   └── useContractData.js  Polls live BitVault state via btc_call
│   ├── lib/
│   │   ├── bitvault.js     BitVault address, ABI encoders, BTC/sats utils
│   │   ├── predictor.js    PricePredictor address, ABI encoders
│   │   └── opnet-rpc.js    JSON-RPC 2.0 client, read calls, fetchContractSecret
│   └── App.jsx             Root; passes wallet object to all components
├── contracts/
│   ├── assembly/
│   │   ├── BitVault.ts         AssemblyScript contract source
│   │   └── PricePredictor.ts   AssemblyScript contract source
│   ├── build/                  Compiled WASM output (git-ignored)
│   │   ├── BitVault.wasm       (~23 KB)
│   │   ├── BitVault.wat        Human-readable text format
│   │   ├── PricePredictor.wasm (~22 KB)
│   │   └── PricePredictor.wat
│   ├── patch-wasm.mjs          Post-build patcher: removes env.abort from BitVault
│   ├── patch-predictor.mjs     Post-build patcher: removes env.abort from PricePredictor
│   ├── asconfig.json           AssemblyScript compiler configuration
│   └── package.json            Contract-only build toolchain
├── .env                        Contract addresses + network config
├── index.html
├── vite.config.js
└── tailwind.config.js
```

---

## Frontend Dev Commands

```bash
# Install dependencies (from project root)
npm install

# Start dev server → http://localhost:5173 (or 5174 if port is busy)
npm run dev

# Production build → dist/
npm run build

# Preview production build locally
npm run preview
```

---

## Contract Build Commands

```bash
# Install contract toolchain (run once from contracts/)
cd contracts
npm install

# Compile BitVault → build/BitVault.wasm  (also runs patch-wasm.mjs)
npm run build

# Compile PricePredictor → build/PricePredictor.wasm  (also runs patch-predictor.mjs)
npm run build:predictor

# Debug builds (source maps, no optimisation)
npm run build:debug
npm run build:predictor-debug
```

> **Note:** There is no `opnet-cli` npm package. Deployment is done through
> the **OP_Wallet browser extension** UI — not via a command-line tool.

---

## OP_NET Standards

### Runtime
- Contracts are written in **AssemblyScript** (TypeScript-like, compiles to WASM32)
- Runtime library: `@btc-vision/btc-runtime` (currently v1.10.12)
- Compiler: `assemblyscript` (`asc`) with `--runtime stub`
- Contracts extend `OP_NET` and must override:
  - `execute(method: Selector, calldata: Calldata): BytesWriter` — called on every interaction
  - `onDeployment(_calldata: Calldata): void` — called once at deploy time (one-time init)
- Register the contract factory at module level: `Blockchain.contract = () => new MyContract()`
- Re-export runtime entry points: `export * from '@btc-vision/btc-runtime/runtime/exports'`

### WASM Build Pipeline
The stub allocator always generates `(import "env" "abort")` which OP_NET does not provide.
The post-build patch scripts fix this automatically:

1. `asc` compiles `*.ts` → `build/*.wasm`
2. `patch-wasm.mjs` / `patch-predictor.mjs`:
   - Removes the `env.abort` entry from the WASM import section
   - Prepends a local `abort_trap` function (body: `unreachable`)
   - Remaps all `call` indices in the code section via `CALL_MAP`

**CALL_MAP** (import order for btc-runtime v1.10.12):
```
old 0 (abort)       → new 7 (abort_trap local)
old 1 (sha256)      → new 0
old 2 (exit)        → new 1
old 3 (environment) → new 2
old 4 (calldata)    → new 3
old 5 (load)        → new 4
old 6 (store)       → new 5
old 7 (emit)        → new 6
old 8+ (locals)     → unchanged
```

If you upgrade `@btc-vision/btc-runtime`, verify the import order in the compiled WAT hasn't
changed before deploying. Run `npm run build` and inspect `build/BitVault.wat` lines 21–28.

### Wallet Integration
- **Wallet**: OP_Wallet only (`window.opnet`)
- **Provider init event**: `opnet#initialized`
- **Key provider methods**: `requestAccounts()`, `getAccounts()`, `getPublicKey()`,
  `getNetwork()`, `getBalance()`, `signAndBroadcastInteraction(params)`, `sendBitcoin(params)`
- No EVM wallets (MetaMask, Petra, Nightly) — ever.

### Contract Addresses
OP_NET contracts use a native `opt1...` address format (bech32m, HRP "opt"):
- Testnet: `opt1...` (45 chars)
- Also accepted by the validator: `tb1p...`, `bc1p...`, `bcrt1p...`

The `CONTRACT_ADDR_REGEX` in `bitvault.js` and `predictor.js` accepts all four prefixes.

### IInteractionParameters — All Required Fields

Every `signAndBroadcastInteraction` call must include **all** of these:

```js
{
  from:            string,   // wallet's opt1... address from getAccounts() — NOT tb1p
  to:              string,   // opt1... contract address — NOT converted to tb1p
  contract:        string,   // 64-char hex from fetchContractSecret() (tweaked pubkey)
  calldata:        Uint8Array,// 4-byte selector + ABI-encoded args
  feeRate:         number,   // sat/vbyte miner fee
  priorityFee:     bigint,   // OP_NET ordering tip in sats
  gasSatFee:       bigint,   // OP_NET execution gas fee in sats (omitting = blank popup)
  utxos:           [],       // always empty — extension self-selects real UTXOs
  optionalInputs:  [],       // must be explicit empty array
  optionalOutputs: [],       // must be explicit empty array
}
```

Do **not** include a `network` field — OP_Wallet reads it from its own chain config.

The `contract` field must be a **64-char hex string**. Never fall back to the `opt1...`
address string — it is 45 chars (odd length) and causes `"Invalid hex string: odd length"`.

---

## Deployed Contracts (Testnet)

| Contract       | Address                                          |
|----------------|--------------------------------------------------|
| BitVault       | `opt1sqr53svaxz3cjksyfhf39fp0mm7d8f55wmsctkd5n` |
| PricePredictor | `opt1sqzsxn2gtah8mr0sjx3mmyr4xm9lvht3cyuuegz5m` |

---

## CRITICAL: Hardcoded Function Selectors

The write selectors below are **hardcoded in `src/lib/bitvault.js`** and must never change.
They are the first 4 bytes of `keccak256(signature)`.

| Function           | Selector     | File             |
|--------------------|--------------|------------------|
| `deposit(uint256)` | `0xb6b55f25` | bitvault.js      |
| `withdraw(uint256)`| `0x2e1a7d4d` | bitvault.js      |

The PricePredictor write selector is computed at module load in `predictor.js`:

| Function              | Signature                  |
|-----------------------|----------------------------|
| `placeBet(uint256[])` | `'placeBet(uint256[])'`    |

Read selectors are computed at runtime via `keccak256` in `opnet-rpc.js`:

| Function                    | Signature string              |
|-----------------------------|-------------------------------|
| `totalValueLocked()`        | `'totalValueLocked()'`        |
| `prizePool()`               | `'prizePool()'`               |
| `totalWinners()`            | `'totalWinners()'`            |
| `activeSavers()`            | `'activeSavers()'`            |
| `currentAPY()`              | `'currentAPY()'`              |
| `getRecentWinners(uint256)` | `'getRecentWinners(uint256)'` |
| `getTotalPool()`            | `'getTotalPool()'`            |
| `getTotalBets()`            | `'getTotalBets()'`            |
| `getSquareBetCount(uint256)`| `'getSquareBetCount(uint256)'`|

**The contract function names must exactly match these strings. Never rename them.**

---

## BitVault Storage Layout

Storage pointers are allocated at module init via `Blockchain.nextPointer`.
The OP20/OP721 base classes in btc-runtime consume pointers before BitVault's module
code runs, so absolute slot numbers are offset. The relative order within BitVault is:

| Pointer (relative) | Key         | Type             | Description                        |
|--------------------|-------------|------------------|------------------------------------|
| tvlPointer         | EMPTY       | StoredU256       | Total Value Locked (satoshis)      |
| prizePoolPointer   | EMPTY       | StoredU256       | Accumulated withdrawal fees (sats) |
| totalWinnersPointer| EMPTY       | StoredU256       | All-time winner count              |
| activeSaversPointer| EMPTY       | StoredU256       | Users with non-zero balance        |
| apyPointer         | EMPTY       | StoredU256       | APY in basis points (written=720 on deploy) |
| balancesPointer    | address     | AddressMemoryMap | sender → balance in sats           |
| winnersAddrPointer | u64 index   | encodePointer    | Winner address by index            |
| winnersAmtPointer  | u64 index   | encodePointer    | Winner prize amount by index       |

Withdrawal fee: **0.10%** (10 bps). Fee goes to prize pool.

## PricePredictor Storage Layout

| Pointer (relative)      | Key       | Type             | Description                   |
|-------------------------|-----------|------------------|-------------------------------|
| totalPoolPointer        | EMPTY     | StoredU256       | Total sats wagered            |
| totalBetsPointer        | EMPTY     | StoredU256       | Total individual bets placed  |
| squareBetCountPointer   | u64 sq    | encodePointer    | Bet count per square (0–99)   |

Fixed bet: **10,000 sats per square** (0.0001 BTC). Max 100 squares per call.

---

## Deployment Guide

### Prerequisites
- OP_Wallet extension installed and set to **Testnet**
- A funded testnet address (use the OP_NET testnet faucet)
- Compiled WASM files in `contracts/build/`

### Step 1 — Build Contracts
```bash
cd contracts
npm install          # first time only
npm run build        # → build/BitVault.wasm
npm run build:predictor  # → build/PricePredictor.wasm
```

### Step 2 — Deploy via OP_Wallet
1. Open OP_Wallet extension → confirm network is **Testnet**
2. Navigate to **Deploy Contract**
3. Upload `contracts/build/BitVault.wasm` → confirm transaction
4. Wait for confirmation → copy the returned `opt1...` address
5. Repeat for `contracts/build/PricePredictor.wasm`

### Step 3 — Update .env
```bash
VITE_BITVAULT_CONTRACT_ADDRESS=opt1<your-bitvault-address>
VITE_PREDICTOR_CONTRACT_ADDRESS=opt1<your-predictor-address>
VITE_NETWORK=testnet
```

### Step 4 — Restart Dev Server
```bash
npm run dev
```

### Step 5 — Verify
1. Open `http://localhost:5173` (or 5174)
2. Yellow "Contract Not Deployed" banner should be **gone**
3. StatsCards load TVL, Prize Pool, APY (7.20%) from live RPC
4. Connect OP_Wallet → Deposit button becomes active

---

## Environment Variables

| Variable                         | Required | Default    | Description                              |
|----------------------------------|----------|------------|------------------------------------------|
| `VITE_BITVAULT_CONTRACT_ADDRESS` | Yes      | —          | Deployed BitVault `opt1...` address      |
| `VITE_PREDICTOR_CONTRACT_ADDRESS`| Yes      | —          | Deployed PricePredictor `opt1...` address|
| `VITE_NETWORK`                   | No       | `testnet`  | `bitcoin` or `testnet`                   |
| `VITE_FEE_RATE`                  | No       | `20`       | Miner fee in sat/vbyte                   |
| `VITE_PRIORITY_FEE`              | No       | `5000`     | OP_NET ordering tip in sats              |
| `VITE_GAS_SAT_FEE`               | No       | `10000`    | OP_NET execution gas fee in sats         |

---

## Design System

- **Base background**: `#050510`
- **Primary neon**: `#00F5FF` (cyan), `#BF00FF` (purple)
- **BTC accent**: `#F97316` (orange)
- **Utility classes**: `glass-card`, `text-shimmer`, `border-glow-cyan`, `border-glow-purple`, `text-glow-cyan`
- BTC amounts always displayed to **8 decimal places**; satoshis shown in tooltips

---

## Key Source Files

| File                               | Purpose                                               |
|------------------------------------|-------------------------------------------------------|
| `src/hooks/useOPWallet.js`         | Wallet connection, signAndBroadcast, sendBitcoin      |
| `src/hooks/useContractData.js`     | Polls live BitVault state via btc_call                |
| `src/lib/bitvault.js`              | BitVault address, ABI encoders, BTC/sats utils        |
| `src/lib/predictor.js`             | PricePredictor address, ABI encoders                  |
| `src/lib/opnet-rpc.js`             | JSON-RPC 2.0 client, fetchContractSecret, fetchUtxos  |
| `src/App.jsx`                      | Root; passes wallet object to all components          |
| `src/components/ActionArea.jsx`    | Deposit/Withdraw UI wired to BitVault contract        |
| `src/components/StatsCards.jsx`    | TVL, Prize Pool, APY from live RPC                    |
| `contracts/assembly/BitVault.ts`   | AssemblyScript BitVault contract source               |
| `contracts/assembly/PricePredictor.ts` | AssemblyScript PricePredictor contract source     |
| `contracts/patch-wasm.mjs`         | Post-build patcher for BitVault.wasm                  |
| `contracts/patch-predictor.mjs`    | Post-build patcher for PricePredictor.wasm            |
| `contracts/asconfig.json`          | AssemblyScript compiler targets and options           |
