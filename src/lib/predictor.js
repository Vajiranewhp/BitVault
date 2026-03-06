/**
 * predictor.js — BTC Price Predictor contract config + calldata encoder
 *
 * Contract function:
 *   placeBet(uint256[])
 *     - uint256[] squares  : array of square numbers (0–99) the user bets on
 *
 *   The contract verifies that the BTC value attached to the tx equals
 *   squares.length × FIXED_BET_SATS (10,000 sats per square).
 *
 * Calldata layout (ABI-encoded):
 *   [4 bytes]  keccak256("placeBet(uint256[])")[0:4]   — function selector
 *   [32 bytes] 0x0000...0020                            — offset to array (=32)
 *   [32 bytes] N                                        — array length
 *   [N×32 bytes] square values, big-endian uint256 each
 *
 * Wallet interaction fields (IInteractionParameters):
 *   from            : opt1... wallet address (NOT tb1p...)
 *   to              : opt1... predictor contract address
 *   contract        : 64-char hex contractSeed from btc_publicKeyInfo
 *   calldata        : Uint8Array (selector + ABI-encoded args)
 *   feeRate         : number (sat/vbyte)
 *   priorityFee     : bigint (sats)
 *   gasSatFee       : bigint (sats)
 *   utxos           : [] — extension self-selects
 *   optionalInputs  : []
 *   optionalOutputs : []
 */

import { keccak256 } from 'js-sha3'

// ─── Contract config ──────────────────────────────────────────────────────────

export const PREDICTOR_CONTRACT_ADDRESS =
  import.meta.env.VITE_PREDICTOR_CONTRACT_ADDRESS ?? ''

export const PREDICTOR_NETWORK =
  import.meta.env.VITE_NETWORK ?? 'testnet'

/** Fixed cost per square in satoshis */
export const FIXED_BET_SATS = 10_000n

// ─── Address validation ───────────────────────────────────────────────────────

const CONTRACT_ADDR_REGEX = /^(bc1p|tb1p|bcrt1p|opt1)[ac-hj-np-z02-9]{38,}$/i

export function isPredictorAddressValid(address) {
  if (!address || typeof address !== 'string') return false
  return CONTRACT_ADDR_REGEX.test(address.trim())
}

/**
 * Returns a human-readable error string if the contract address is
 * missing or malformed, or null if it looks correct.
 */
export function getPredictorAddressError() {
  const addr = PREDICTOR_CONTRACT_ADDRESS
  if (!addr || addr.trim() === '') {
    return 'Price Predictor contract not yet deployed. Add VITE_PREDICTOR_CONTRACT_ADDRESS to your .env file and restart the dev server.'
  }
  if (!isPredictorAddressValid(addr)) {
    return `Invalid contract address "${addr.slice(0, 20)}…". Expected a P2TR (bc1p / tb1p / bcrt1p) or OP_NET (opt1) address.`
  }
  return null
}

// ─── Fee constants (inherit from .env or use sane defaults) ──────────────────

export const DEFAULT_FEE_RATE     = Number(import.meta.env.VITE_FEE_RATE     ?? 20)
export const DEFAULT_PRIORITY_FEE = BigInt(import.meta.env.VITE_PRIORITY_FEE ?? 5_000)
export const DEFAULT_GAS_SAT_FEE  = BigInt(import.meta.env.VITE_GAS_SAT_FEE  ?? 10_000)

/**
 * Minimum sats to hold back for miner fees + priority + gas + buffer.
 * At 20 sat/vbyte × 900 vbytes ≈ 18,000 + 5,000 + 10,000 + 1,000 = 34,000
 */
export const MIN_FEE_RESERVE_SATS = BigInt(
  Math.ceil(DEFAULT_FEE_RATE * 900) +
  Number(DEFAULT_PRIORITY_FEE) +
  Number(DEFAULT_GAS_SAT_FEE) +
  1_000,
)

// ─── ABI helpers ──────────────────────────────────────────────────────────────

/** Compute the 4-byte function selector from a Solidity-style signature string. */
function computeSelector(sig) {
  const hex = keccak256(sig)          // 64-char hex string
  return Uint8Array.from([0, 2, 4, 6].map(i => parseInt(hex.slice(i, i + 2), 16)))
}

/** ABI-encode a single uint256 as 32 big-endian bytes. */
function encodeUint256(value) {
  const buf = new Uint8Array(32)
  let v = BigInt(value)
  for (let i = 31; i >= 0; i--) { buf[i] = Number(v & 0xffn); v >>= 8n }
  return buf
}

/**
 * ABI-encode uint256[] (dynamic array).
 *
 * Layout:
 *   [32] offset word = 32  (pointer to start of array data)
 *   [32] length = N
 *   [N×32] element values
 */
function encodeSquaresCalldata(squares) {
  const N   = squares.length
  const out = new Uint8Array(32 + 32 + N * 32)
  out.set(encodeUint256(32), 0)           // offset
  out.set(encodeUint256(N),  32)          // length
  squares.forEach((n, i) => out.set(encodeUint256(n), 64 + i * 32))
  return out
}

// Selector is constant — compute once at module load.
const PLACE_BET_SELECTOR = computeSelector('placeBet(uint256[])')

// ─── Param builder ────────────────────────────────────────────────────────────

/**
 * Build IInteractionParameters for placeBet().
 *
 * @param {number[]}    squares        Square numbers (0–99) the user is betting on
 * @param {string}      fromAddress    Connected wallet's opt1... address
 * @param {string|null} contractSecret 64-char hex from btc_publicKeyInfo, or null
 * @returns {IInteractionParameters}
 * @throws {Error} if address is not configured or inputs are invalid
 */
export function buildPlaceBetParams(squares, fromAddress, contractSecret = null) {
  const addrError = getPredictorAddressError()
  if (addrError) throw new Error(addrError)
  if (!fromAddress) throw new Error('Wallet address required for placeBet')
  if (!squares || squares.length === 0) throw new Error('Select at least one square before placing a bet')
  if (!contractSecret || contractSecret.length !== 64) {
    throw new Error('Could not load contract configuration from OP_NET. Ensure the contract is deployed and the node is reachable.')
  }

  const args     = encodeSquaresCalldata(squares)
  const calldata = new Uint8Array(4 + args.length)
  calldata.set(PLACE_BET_SELECTOR, 0)
  calldata.set(args, 4)

  return {
    from:            fromAddress.trim(),
    to:              PREDICTOR_CONTRACT_ADDRESS,
    contract:        contractSecret,
    calldata,
    feeRate:         DEFAULT_FEE_RATE,
    priorityFee:     DEFAULT_PRIORITY_FEE,
    gasSatFee:       DEFAULT_GAS_SAT_FEE,
    utxos:           [],
    optionalInputs:  [],
    optionalOutputs: [],
  }
}

/** Validate the user has enough balance to cover bets + fees. */
export function validateBetBalance(squareCount, confirmedBalanceSats) {
  const total   = BigInt(squareCount) * FIXED_BET_SATS
  const balance = BigInt(confirmedBalanceSats ?? 0n)
  const needed  = total + MIN_FEE_RESERVE_SATS

  if (balance < MIN_FEE_RESERVE_SATS) {
    return `Balance too low to cover network fees. Need at least ${Number(MIN_FEE_RESERVE_SATS) / 1e8} BTC.`
  }
  if (balance < needed) {
    return `Insufficient balance. Need ₿ ${(Number(needed) / 1e8).toFixed(8)} (bet + fees), have ₿ ${(Number(balance) / 1e8).toFixed(8)}.`
  }
  return null
}
