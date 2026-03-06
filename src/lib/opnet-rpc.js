/**
 * opnet-rpc.js — Lightweight OP_NET JSON-RPC 2.0 client
 *
 * Endpoints (JSON-RPC 2.0 POST):
 *   Mainnet : https://mainnet.opnet.org/api/v1/json-rpc
 *   Regtest : https://regtest.opnet.org/api/v1/json-rpc
 *
 * Used RPC methods:
 *   btc_call          — read-only contract call (like eth_call)
 *   btc_getBalance    — get Bitcoin address balance in satoshis
 *   btc_blockNumber   — latest block height
 */

import { keccak256 } from 'js-sha3'

// ─── Bech32m address normalisation ────────────────────────────────────────────
// OP_NET contract addresses use HRP "opt" (e.g. opt1sqp5...).
// btc_call requires a standard Bitcoin bech32m address (tb1.../bc1...).
// We re-encode the identical 5-bit payload with the Bitcoin HRP.

const _CS = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'
const _CG = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3]

function _pm(v) {
  let c = 1
  for (const x of v) {
    const b = c >> 25; c = ((c & 0x1ffffff) << 5) ^ x
    for (let i = 0; i < 5; i++) if ((b >> i) & 1) c ^= _CG[i]
  }
  return c
}
function _he(hrp) {
  const r = []; for (const ch of hrp) r.push(ch.charCodeAt(0) >> 5)
  r.push(0);    for (const ch of hrp) r.push(ch.charCodeAt(0) & 31)
  return r
}
function _ck(hrp, data) {
  const p = _pm([..._he(hrp), ...data, 0, 0, 0, 0, 0, 0]) ^ 0x2bc830a3
  return Array.from({ length: 6 }, (_, i) => (p >> (5 * (5 - i))) & 31)
}

/**
 * Decode a P2TR bech32m address (tb1p.../bc1p.../bcrt1p...) and return
 * the scriptPubKey hex: '5120' + 32-byte witness program as hex.
 * Returns null if the address cannot be decoded or is not SegWit v1.
 */
function p2trToScriptHex(addr) {
  if (!addr) return null
  const s = addr.trim().toLowerCase()
  const sep = s.lastIndexOf('1')
  if (sep < 1) return null
  const hrp = s.slice(0, sep)
  const vals = []
  for (const ch of s.slice(sep + 1)) {
    const i = _CS.indexOf(ch); if (i < 0) return null; vals.push(i)
  }
  if (vals.length < 6 || _pm([..._he(hrp), ...vals]) !== 0x2bc830a3) return null
  const data = vals.slice(0, -6)
  if (data[0] !== 1) return null  // witness version must be 1 (P2TR)
  let acc = 0, bits = 0
  const prog = []
  for (const v of data.slice(1)) {
    acc = (acc << 5) | v; bits += 5
    while (bits >= 8) { bits -= 8; prog.push((acc >> bits) & 0xff) }
  }
  if (prog.length !== 32) return null
  return '5120' + prog.map(b => b.toString(16).padStart(2, '0')).join('')
}

/**
 * If addr is an OP_NET opt1... address, re-encode it with the Bitcoin HRP
 * for the given network and return the result.  Already-Bitcoin addresses
 * (bc1.../tb1.../bcrt1...) are returned unchanged.
 */
function toBitcoinAddr(addr, network) {
  if (!addr) return addr
  const s = addr.trim().toLowerCase()
  if (/^(bc1|tb1|bcrt1)/.test(s)) return s
  const sep = s.lastIndexOf('1')
  if (sep < 1) return s
  const hrp = s.slice(0, sep); const vals = []
  for (const ch of s.slice(sep + 1)) {
    const i = _CS.indexOf(ch); if (i < 0) return s; vals.push(i)
  }
  if (vals.length < 6 || _pm([..._he(hrp), ...vals]) !== 0x2bc830a3) return s
  const data = vals.slice(0, -6)
  const bhrp = network === 'bitcoin' ? 'bc' : network === 'regtest' ? 'bcrt' : 'tb'
  return bhrp + '1' + [...data, ..._ck(bhrp, data)].map(d => _CS[d]).join('')
}

// ─── Endpoints ────────────────────────────────────────────────────────────────

const ENDPOINTS = {
  bitcoin: 'https://mainnet.opnet.org/api/v1/json-rpc',
  testnet: 'https://testnet.opnet.org/api/v1/json-rpc',
}

function endpoint(network) {
  return ENDPOINTS[network] ?? ENDPOINTS.testnet
}

// ─── Low-level RPC ────────────────────────────────────────────────────────────

let _reqId = 1

async function rpc(network, method, params, timeoutMs = 15_000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const res = await fetch(endpoint(network), {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      signal:  controller.signal,
      body: JSON.stringify({
        jsonrpc: '2.0',
        method,
        params,
        id: _reqId++,
      }),
    })

    if (!res.ok) throw new Error(`HTTP ${res.status}`)

    const json = await res.json()
    if (json.error) throw new Error(json.error.message ?? `RPC error: ${method}`)
    return json.result
  } finally {
    clearTimeout(timer)
  }
}

// ─── ABI Encoding ─────────────────────────────────────────────────────────────

/**
 * Compute the 4-byte function selector for a given signature string.
 * e.g. functionSelector('totalValueLocked()') → '0x12345678'
 */
export function functionSelector(sig) {
  const hash = keccak256(sig)
  return '0x' + hash.slice(0, 8)   // 4 bytes = 8 hex chars
}

/** Encode a uint256 argument as a 32-byte hex string (no 0x prefix) */
function encodeUint256Hex(value) {
  return BigInt(value).toString(16).padStart(64, '0')
}

/** Build hex calldata for a no-argument function call */
export function encodeCall(sig) {
  return functionSelector(sig)
}

/** Build hex calldata for a function with a single uint256 argument */
export function encodeCallUint256(sig, value) {
  return functionSelector(sig) + encodeUint256Hex(value)
}

// ─── Decode Helpers ───────────────────────────────────────────────────────────

/**
 * Decode a hex-encoded uint256 result from btc_call.
 * Returns a BigInt (in satoshis for BTC amounts).
 */
export function decodeUint256(hexResult) {
  if (!hexResult) return 0n
  const clean = hexResult.startsWith('0x') ? hexResult.slice(2) : hexResult
  if (!clean || clean === '0'.repeat(clean.length)) return 0n
  try {
    return BigInt('0x' + clean.slice(-64))
  } catch {
    return 0n
  }
}

/**
 * Attempt to decode a tuple array of (address, uint256) winner pairs.
 * Each winner occupies 64 bytes: 32-byte address + 32-byte amount.
 */
export function decodeWinnerArray(hexResult) {
  if (!hexResult) return []
  const clean = hexResult.startsWith('0x') ? hexResult.slice(2) : hexResult
  if (clean.length < 128) return []

  const winners = []
  try {
    // Skip ABI offset + length prefix (first 2 × 64 chars = 128 chars)
    const dataStart = 128
    const countHex  = clean.slice(64, 128)
    const count     = Number(BigInt('0x' + countHex))
    if (count === 0 || count > 50) return []

    for (let i = 0; i < count; i++) {
      const base    = dataStart + i * 128
      const addrHex = clean.slice(base, base + 64)
      const amtHex  = clean.slice(base + 64, base + 128)
      const address = '0x' + addrHex.slice(-40)   // last 20 bytes = address
      const amount  = BigInt('0x' + amtHex)
      winners.push({ address, amount })
    }
  } catch {
    return []
  }
  return winners
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Read-only contract call (btc_call).
 *
 * @param {string} contractAddress  Contract address
 * @param {string} calldataHex      Hex calldata (with 0x prefix)
 * @param {string} network          'bitcoin' | 'testnet'
 * @returns {Promise<string|null>}  Hex result string, or null on error
 */
export async function callContract(contractAddress, calldataHex, network = 'testnet') {
  try {
    const result = await rpc(network, 'btc_call', {
      to:   contractAddress,
      data: calldataHex,
    })
    // result.returnValue or result.data depending on version
    return result?.returnValue ?? result?.data ?? result ?? null
  } catch (err) {
    console.warn('[OP_NET RPC] btc_call failed:', err.message)
    return null
  }
}

/**
 * Get raw BTC balance for an address (satoshis as bigint).
 *
 * @param {string} address  Bitcoin address
 * @param {string} network  'bitcoin' | 'testnet'
 * @returns {Promise<bigint>}
 */
export async function getAddressBalance(address, network = 'testnet') {
  try {
    const result = await rpc(network, 'btc_getBalance', { address })
    return decodeUint256(result)
  } catch (err) {
    console.warn('[OP_NET RPC] btc_getBalance failed:', err.message)
    return 0n
  }
}

/**
 * Get the current block number.
 *
 * @param {string} network  'bitcoin' | 'testnet'
 * @returns {Promise<number>}
 */
export async function getBlockNumber(network = 'testnet') {
  try {
    const result = await rpc(network, 'btc_blockNumber', {})
    return Number(result ?? 0)
  } catch {
    return 0
  }
}

/**
 * Fetch the 32-byte contract secret for IInteractionParameters.contract.
 *
 * OP_NET P2OP addresses (opt1...) encode hash160(32-byte-secret), so the
 * secret cannot be recovered locally. We fetch it via btc_publicKeyInfo.
 * The extension expects a 64-char hex string (no 0x prefix).
 *
 * @param {string} contractAddress  P2OP / P2TR contract address
 * @param {string} network          'bitcoin' | 'testnet'
 * @returns {Promise<string|null>}  64-char hex string, or null on failure
 */
export async function fetchContractSecret(contractAddress, network = 'testnet') {
  // Try opt1 address directly first (matching SDK behaviour), then the
  // Bitcoin-HRP equivalent.  Server may accept one but not the other.
  const btcAddr    = toBitcoinAddr(contractAddress, network)
  const candidates = [contractAddress, btcAddr].filter(
    (a, i, arr) => a && arr.indexOf(a) === i,
  )

  for (const addr of candidates) {
    try {
      console.log('[OP_NET RPC] btc_publicKeyInfo lookup:', addr)
      const rawResult = await rpc(network, 'btc_publicKeyInfo', [[addr]])
      console.log('[OP_NET RPC] btc_publicKeyInfo result:', JSON.stringify(rawResult))

      const info = rawResult?.[addr] ?? rawResult?.[contractAddress]
      if (!info || info.error) {
        console.warn('[OP_NET RPC] btc_publicKeyInfo: no info for', addr, info?.error ?? '')
        continue
      }

      const secret = info.mldsaHashedPublicKey ?? info.tweakedPubkey ?? null
      if (!secret) { console.warn('[OP_NET RPC] no usable key in response', info); continue }

      const hex = secret.startsWith('0x') ? secret.slice(2) : secret
      if (hex.length === 64 && hex.length % 2 === 0) {
        console.log('[OP_NET RPC] contract secret:', hex)
        return hex
      }
      console.warn('[OP_NET RPC] unexpected secret length', hex.length, '— skipping')
    } catch (err) {
      console.warn('[OP_NET RPC] btc_publicKeyInfo failed for', addr, err.message)
    }
  }

  console.warn('[OP_NET RPC] could not fetch contract secret for', contractAddress)
  return null
}

/**
 * Fetch UTXOs for a Bitcoin address (btc_getUTXOs).
 *
 * Maps the raw RPC response to the UTXO shape expected by
 * ITransactionParameters: value as bigint, raw tx in nonWitnessUtxo.
 *
 * @param {string} address      OP_NET / Bitcoin address to query
 * @param {string} network      'bitcoin' | 'testnet'
 * @param {string|null} p2trAddress  Wallet's Bitcoin P2TR address (tb1p...).
 *   When provided, the dev-mode mock UTXO will use the correct P2TR
 *   scriptPubKey hex derived from this address instead of a zero-key dummy.
 * @returns {Promise<Array<{transactionId,outputIndex,value,scriptPubKey,nonWitnessUtxo}>>}
 */
export async function fetchUtxos(address, network = 'testnet', p2trAddress = null) {
  try {
    const result = await rpc(network, 'btc_getUTXOs', { address })
    // Response shape: { confirmed: [...], raw: [...], pending: [...] }
    // or a plain array in older node versions.
    const list = Array.isArray(result)
      ? result
      : Array.isArray(result?.confirmed) ? result.confirmed : []
    if (list.length === 0) return []
    return list.map(u => ({
      transactionId:  u.transactionId,
      outputIndex:    u.outputIndex,
      value:          BigInt(u.value),
      scriptPubKey:   u.scriptPubKey,
      nonWitnessUtxo: u.raw ?? null,
    }))
  } catch (err) {
    console.warn('[OP_NET RPC] btc_getUTXOs failed:', err.message)
    return []
  }
}

