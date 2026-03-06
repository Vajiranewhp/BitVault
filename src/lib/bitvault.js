/**
 * bitvault.js — BitVault contract config + calldata encoder
 *
 * OP_NET contract address MUST be a P2TR (Pay-to-Taproot) address:
 *   Testnet : tb1p...   (62 chars, bech32m)
 *   Mainnet : bc1p...   (62 chars, bech32m)
 *   Regtest : bcrt1p... (64 chars, bech32m)
 *
 * OP_NET calldata format (IInteractionParameters):
 *   calldata    : Uint8Array — 4-byte selector + ABI-encoded args
 *   feeRate     : number    — sat/vbyte (Bitcoin miner fee rate)
 *   priorityFee : bigint    — extra tip in sats for OP_NET ordering
 *   gasSatFee   : bigint    — OP_NET contract execution gas fee in sats
 *
 * NOTE: Do NOT include a 'network' field — OP_Wallet reads the network
 *       from its own chain configuration (wallet.getChainType()) and
 *       overrides any value we pass.
 *
 * Function selectors (keccak256 of signature, first 4 bytes):
 *   deposit(uint256)  → 0xb6b55f25
 *   withdraw(uint256) → 0x2e1a7d4d
 */

// ─── Contract config ──────────────────────────────────────────────────────────

export const BITVAULT_CONTRACT_ADDRESS =
  import.meta.env.VITE_BITVAULT_CONTRACT_ADDRESS ?? ''

export const BITVAULT_NETWORK =
  import.meta.env.VITE_NETWORK ?? 'testnet'

// ─── Address validation ───────────────────────────────────────────────────────

/**
 * Valid contract address prefixes recognised by OP_NET:
 *
 *   bc1p   — Bitcoin mainnet P2TR (Taproot)
 *   tb1p   — Bitcoin testnet P2TR (Taproot)
 *   bcrt1p — Bitcoin regtest P2TR (Taproot)
 *   opt1   — OP_NET native contract address format
 *
 * The wallet does full cryptographic validation internally;
 * this is a lightweight prefix + minimum-length check only.
 */
const CONTRACT_ADDR_REGEX = /^(bc1p|tb1p|bcrt1p|opt1)[ac-hj-np-z02-9]{38,}$/i

/**
 * Returns true if the address is a well-formed OP_NET contract address.
 */
export function isValidP2TRAddress(address) {
  if (!address || typeof address !== 'string') return false
  return CONTRACT_ADDR_REGEX.test(address.trim())
}

/**
 * Returns a human-readable error string if the contract address is
 * not configured or not a valid OP_NET address, or null if it's fine.
 */
export function getContractAddressError() {
  const addr = BITVAULT_CONTRACT_ADDRESS
  if (!addr || addr === 'PASTE_YOUR_DEPLOYED_P2TR_ADDRESS_HERE' || addr === '') {
    return 'Contract address not set. Add VITE_BITVAULT_CONTRACT_ADDRESS to your .env file and restart the server.'
  }
  if (!isValidP2TRAddress(addr)) {
    return `Invalid contract address "${addr.slice(0, 20)}…". Expected a P2TR address (bc1p / tb1p / bcrt1p) or OP_NET contract address (opt1).`
  }
  return null
}

// ─── Fee constants ────────────────────────────────────────────────────────────

/**
 * Fee rate in sat/vbyte.
 * OP_NET interaction txs are ~500–900 vbytes on Bitcoin L1.
 * 20 sat/vbyte × 900 vbytes ≈ 18,000 sats in miner fees.
 */
export const DEFAULT_FEE_RATE = Number(import.meta.env.VITE_FEE_RATE ?? 20)

/**
 * Priority fee (sats) on top of the miner fee.
 * Helps with OP_NET contract execution ordering.
 */
export const DEFAULT_PRIORITY_FEE = BigInt(import.meta.env.VITE_PRIORITY_FEE ?? 5_000)

/**
 * Gas fee (sats) paid to OP_NET for contract execution.
 * Required field in ITransactionParameters — wallet won't display the
 * fee breakdown (causing a blank popup) if this is missing.
 */
export const DEFAULT_GAS_SAT_FEE = BigInt(import.meta.env.VITE_GAS_SAT_FEE ?? 10_000)

/**
 * Minimum sats held back from any deposit for miner + priority + gas fees + buffer.
 * At 20 sat/vbyte: ceil(20 × 900) + 5,000 + 10,000 + 1,000 = 34,000 sats ≈ 0.00034 BTC
 */
export const MIN_FEE_RESERVE_SATS = BigInt(
  Math.ceil(DEFAULT_FEE_RATE * 900) + Number(DEFAULT_PRIORITY_FEE) + Number(DEFAULT_GAS_SAT_FEE) + 1_000
)

// ─── ABI encoding ─────────────────────────────────────────────────────────────

function hexToBytes(hex) {
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.slice(i, i + 2), 16)
  }
  return bytes
}

const SELECTORS = {
  deposit:  hexToBytes('b6b55f25'),  // keccak256("deposit(uint256)")[0:4]
  withdraw: hexToBytes('2e1a7d4d'),  // keccak256("withdraw(uint256)")[0:4]
}

function encodeUint256(value) {
  const buf = new Uint8Array(32)
  let v = BigInt(value)
  for (let i = 31; i >= 0; i--) {
    buf[i] = Number(v & 0xffn)
    v >>= 8n
  }
  return buf
}

function buildCalldata(selector, argBytes) {
  const out = new Uint8Array(selector.length + argBytes.length)
  out.set(selector, 0)
  out.set(argBytes, selector.length)
  return out
}

// ─── Param builders ───────────────────────────────────────────────────────────

/**
 * Build InteractionParametersWithoutSigner for deposit().
 * Throws if the contract address is not a valid P2TR address.
 *
 * @param {bigint} amountSats
 * @param {string} fromAddress    - Connected wallet address (required by OP_Wallet)
 * @param {Array}  utxos          - UTXOs for the transaction
 * @param {string|null} contractSecret - 64-char hex contractSeed from btc_publicKeyInfo,
 *   or null to fall back to the raw contract address string.
 * @returns {InteractionParametersWithoutSigner}
 */
export function buildDepositParams(amountSats, fromAddress, utxos = [], contractSecret = null) {
  const addrError = getContractAddressError()
  if (addrError) throw new Error(addrError)
  if (!fromAddress) throw new Error('Wallet address required for deposit')
  if (!contractSecret || contractSecret.length !== 64) {
    throw new Error('Could not load contract configuration from OP_NET. Ensure the contract is deployed and the node is reachable.')
  }

  const from = fromAddress.trim()

  const sats = BigInt(amountSats)
  if (sats <= 0n) throw new Error('Deposit amount must be greater than 0')

  return {
    from,
    to:              BITVAULT_CONTRACT_ADDRESS,
    contract:        contractSecret,
    calldata:        buildCalldata(SELECTORS.deposit, encodeUint256(sats)),
    feeRate:         DEFAULT_FEE_RATE,
    priorityFee:     DEFAULT_PRIORITY_FEE,
    gasSatFee:       DEFAULT_GAS_SAT_FEE,
    utxos,
    optionalInputs:  [],
    optionalOutputs: [],
  }
}

/**
 * Build InteractionParametersWithoutSigner for withdraw().
 * Throws if the contract address is not a valid P2TR address.
 *
 * @param {bigint} amountSats
 * @param {string} fromAddress    - Connected wallet address (required by OP_Wallet)
 * @param {Array}  utxos          - UTXOs for the transaction
 * @param {string|null} contractSecret - 64-char hex contractSeed from btc_publicKeyInfo,
 *   or null to fall back to the raw contract address string.
 * @returns {InteractionParametersWithoutSigner}
 */
export function buildWithdrawParams(amountSats, fromAddress, utxos = [], contractSecret = null) {
  const addrError = getContractAddressError()
  if (addrError) throw new Error(addrError)
  if (!fromAddress) throw new Error('Wallet address required for withdraw')
  if (!contractSecret || contractSecret.length !== 64) {
    throw new Error('Could not load contract configuration from OP_NET. Ensure the contract is deployed and the node is reachable.')
  }

  const from = fromAddress.trim()

  const sats = BigInt(amountSats)
  if (sats <= 0n) throw new Error('Withdraw amount must be greater than 0')

  return {
    from,
    to:              BITVAULT_CONTRACT_ADDRESS,
    contract:        contractSecret,
    calldata:        buildCalldata(SELECTORS.withdraw, encodeUint256(sats)),
    feeRate:         DEFAULT_FEE_RATE,
    priorityFee:     DEFAULT_PRIORITY_FEE,
    gasSatFee:       DEFAULT_GAS_SAT_FEE,
    utxos,
    optionalInputs:  [],
    optionalOutputs: [],
  }
}

// ─── Conversion & validation helpers ─────────────────────────────────────────

/** BTC string → satoshis as BigInt */
export function btcToSats(btcAmount) {
  const btc = parseFloat(btcAmount)
  if (isNaN(btc) || btc < 0) return 0n
  return BigInt(Math.round(btc * 1e8))
}

/** Satoshis BigInt/number → BTC string (8 dp) */
export function satsToBTC(sats) {
  if (sats == null || sats === '') return '0.00000000'
  return (Number(BigInt(sats)) / 1e8).toFixed(8)
}

/**
 * Validate a deposit amount against the wallet balance.
 * @param {bigint} amountSats
 * @param {bigint} balanceSats  Confirmed wallet balance
 * @returns {string|null}  Error message, or null if valid
 */
export function validateDepositAmount(amountSats, balanceSats) {
  const amount  = BigInt(amountSats)
  const balance = BigInt(balanceSats ?? 0n)

  if (amount <= 0n) return 'Amount must be greater than 0'
  if (amount < 10_000n) return 'Minimum deposit is 10,000 sats (0.0001 BTC)'
  if (balance < MIN_FEE_RESERVE_SATS) {
    return `Balance too low to cover miner fees. Need at least ${satsToBTC(MIN_FEE_RESERVE_SATS)} BTC.`
  }
  if (amount > balance - MIN_FEE_RESERVE_SATS) {
    const max = balance - MIN_FEE_RESERVE_SATS
    return `Maximum deposit is ${satsToBTC(max)} BTC (${satsToBTC(MIN_FEE_RESERVE_SATS)} BTC reserved for fees).`
  }
  return null
}

/**
 * Validate a withdraw amount.
 * @param {bigint} amountSats
 * @returns {string|null}
 */
export function validateWithdrawAmount(amountSats) {
  const amount = BigInt(amountSats)
  if (amount <= 0n) return 'Amount must be greater than 0'
  if (amount < 10_000n) return 'Minimum withdrawal is 10,000 sats (0.0001 BTC)'
  return null
}
