/**
 * useOPWallet — React hook for OP_Wallet (Bitcoin/OP_NET Layer 1)
 *
 * OP_Wallet injects itself as window.opnet and fires the
 * 'opnet#initialized' window event when ready.
 *
 * Exposed provider methods used here:
 *   requestAccounts()           → string[]   (OP_NET opt1... addresses)
 *   getAccounts()               → string[]   (OP_NET opt1... addresses)
 *   getPublicKey()              → string     (hex, 32 or 33 bytes)
 *   getNetwork()                → string     ('bitcoin' | 'testnet' | 'regtest')
 *   getBalance()                → { confirmed: bigint, unconfirmed: bigint, total: bigint }
 *   signAndBroadcastInteraction(params) → [BroadcastedTx, BroadcastedTx, UTXO[], string]
 *   sendBitcoin(params)         → BitcoinTransferBase
 *
 * NOTE: getAccounts() returns OP_NET-native opt1... addresses. The `from`
 * field in signAndBroadcastInteraction must use this opt1... address — the
 * extension rejects tb1p... with "invalid prefix". We still derive the
 * Bitcoin P2TR address (tb1p...) from getPublicKey() for UTXO scriptPubKey.
 *
 * Events emitted by the provider:
 *   accountsChanged   → string[]
 *   networkChanged    → { network: string, chainType: ChainType }
 *   disconnect        → ProviderError
 */

import { useState, useEffect, useCallback, useRef } from 'react'

// ─── Constants ───────────────────────────────────────────────────────────────

const INITIALIZED_EVENT = 'opnet#initialized'

// ─── Bech32m (P2TR address derivation) ───────────────────────────────────────
// Minimal self-contained implementation of BIP-350 bech32m encoding.
// Used to convert the wallet's x-only Schnorr public key → tb1p.../bc1p... address.

const _CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'
const _GEN     = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3]
const _M_CONST = 0x2bc830a3   // bech32m constant (differs from bech32's 0x01)

function _polymod(vals) {
  let c = 1
  for (const v of vals) {
    const b = c >> 25
    c = ((c & 0x1ffffff) << 5) ^ v
    for (let i = 0; i < 5; i++) if ((b >> i) & 1) c ^= _GEN[i]
  }
  return c
}

function _hrpExpand(hrp) {
  const r = []
  for (const ch of hrp) r.push(ch.charCodeAt(0) >> 5)
  r.push(0)
  for (const ch of hrp) r.push(ch.charCodeAt(0) & 31)
  return r
}

function _checksum(hrp, data) {
  const poly = _polymod([..._hrpExpand(hrp), ...data, 0, 0, 0, 0, 0, 0]) ^ _M_CONST
  return Array.from({ length: 6 }, (_, i) => (poly >> (5 * (5 - i))) & 31)
}

function _convertBits(data, from, to) {
  let acc = 0, bits = 0
  const out = [], maxv = (1 << to) - 1
  for (const v of data) {
    acc = (acc << from) | v
    bits += from
    while (bits >= to) { bits -= to; out.push((acc >> bits) & maxv) }
  }
  if (bits > 0) out.push((acc << (to - bits)) & maxv)
  return out
}

/**
 * Derive a P2TR bech32m address from a Schnorr public key.
 *
 * @param {string} pubkeyHex  32-byte x-only key (64 hex chars) OR
 *                            33-byte compressed key (66 hex chars, 02/03 prefix)
 * @param {string} network    'bitcoin' | 'testnet' | 'regtest'
 * @returns {string}          e.g. 'tb1p...' for testnet
 */
function pubkeyToP2TR(pubkeyHex, network) {
  const hrp = network === 'bitcoin' ? 'bc' : network === 'regtest' ? 'bcrt' : 'tb'
  // Strip the 02/03 prefix if it's a 33-byte compressed key
  const hex  = pubkeyHex.length === 66 ? pubkeyHex.slice(2) : pubkeyHex
  const prog = Array.from({ length: 32 }, (_, i) =>
    parseInt(hex.slice(i * 2, i * 2 + 2), 16))
  const data = [1, ..._convertBits(prog, 8, 5)]
  return hrp + '1' + [...data, ..._checksum(hrp, data)].map(d => _CHARSET[d]).join('')
}

// ─── Helper ──────────────────────────────────────────────────────────────────

/** Returns window.opnet if the extension is installed, else null. */
function getProvider() {
  if (typeof window !== 'undefined' && window.opnet) {
    return window.opnet
  }
  return null
}

/** Format satoshis → BTC string (8 decimal places) */
export function satsToBTC(sats) {
  if (sats == null) return '0.00000000'
  return (Number(BigInt(sats)) / 1e8).toFixed(8)
}

// ─── Hook ────────────────────────────────────────────────────────────────────

export function useOPWallet() {
  const [address, setAddress]         = useState(null)   // OP_NET opt1... account address
  const [p2trAddress, setP2TRAddress] = useState(null)   // Bitcoin tb1p... Taproot address
  const [publicKey, setPublicKey]     = useState(null)
  const [network, setNetwork]         = useState(null)
  const [balance, setBalance]         = useState(null)
  const [isConnecting, setIsConnecting] = useState(false)
  const [error, setError]             = useState(null)

  const providerRef = useRef(null)

  // ── Fetch wallet metadata after connecting ──────────────────────────────
  const refreshWalletInfo = useCallback(async (provider) => {
    try {
      const [pk, net, bal] = await Promise.all([
        provider.getPublicKey(),
        provider.getNetwork(),
        provider.getBalance(),
      ])
      setPublicKey(pk)
      setNetwork(net)
      setBalance(bal)
      // Derive the Bitcoin P2TR address from the public key.
      // getAccounts() returns opt1... (OP_NET native), but signAndBroadcastInteraction
      // requires the standard bech32m Taproot address in the `from` field.
      if (pk) {
        const p2tr = pubkeyToP2TR(pk, net ?? 'testnet')
        setP2TRAddress(p2tr)
        console.log('[BitVault] Derived P2TR address:', p2tr)
      }
    } catch (err) {
      console.warn('[BitVault] Could not fetch wallet info:', err)
    }
  }, [])

  // ── Internal reset ──────────────────────────────────────────────────────
  const resetState = useCallback(() => {
    setAddress(null)
    setP2TRAddress(null)
    setPublicKey(null)
    setNetwork(null)
    setBalance(null)
    setError(null)
  }, [])

  // ── Attach event listeners to the provider ──────────────────────────────
  const attachListeners = useCallback((provider) => {
    provider.on('accountsChanged', (accounts) => {
      if (!accounts || accounts.length === 0) {
        resetState()
      } else {
        setAddress(accounts[0])
        refreshWalletInfo(provider)
      }
    })

    provider.on('networkChanged', ({ network: net }) => {
      setNetwork(net)
    })

    provider.on('disconnect', () => {
      resetState()
    })
  }, [resetState, refreshWalletInfo])

  // ── On mount: detect provider (immediately + on init event) ────────────
  useEffect(() => {
    const tryInit = async () => {
      const provider = getProvider()
      if (!provider) return

      providerRef.current = provider
      attachListeners(provider)

      try {
        const accounts = await provider.getAccounts()
        if (accounts && accounts.length > 0) {
          setAddress(accounts[0])
          await refreshWalletInfo(provider)
        }
      } catch {
        // Not yet connected — fine, user must click Connect
      }
    }

    tryInit()
    window.addEventListener(INITIALIZED_EVENT, tryInit)
    return () => window.removeEventListener(INITIALIZED_EVENT, tryInit)
  }, [attachListeners, refreshWalletInfo])

  // ── Public: connect (shows wallet popup) ───────────────────────────────
  const connect = useCallback(async () => {
    setError(null)
    setIsConnecting(true)

    try {
      const provider = getProvider()

      if (!provider) {
        throw new Error(
          'OP_Wallet extension not found.\nPlease install OP_Wallet from the Chrome Web Store and refresh this page.'
        )
      }

      providerRef.current = provider
      attachListeners(provider)

      const accounts = await provider.requestAccounts()

      if (!accounts || accounts.length === 0) {
        throw new Error('No accounts returned. Did you approve the connection in OP_Wallet?')
      }

      setAddress(accounts[0])
      await refreshWalletInfo(provider)
    } catch (err) {
      const message = err?.message ?? 'Unknown error connecting to OP_Wallet'
      setError(message)
      console.error('[BitVault] Wallet connect error:', err)
    } finally {
      setIsConnecting(false)
    }
  }, [attachListeners, refreshWalletInfo])

  // ── Public: disconnect ─────────────────────────────────────────────────
  const disconnect = useCallback(() => {
    resetState()
    providerRef.current = null
  }, [resetState])

  // ── Public: sign + broadcast a contract interaction ────────────────────
  const signAndBroadcast = useCallback(async (interactionParams) => {
    const provider = providerRef.current ?? getProvider()

    if (!provider)   throw new Error('OP_Wallet not connected')
    if (!address)    throw new Error('No account connected')

    console.log('[BitVault] from (P2TR):', p2trAddress)
    console.log('[BitVault] signAndBroadcast params:', JSON.stringify(interactionParams, (_, v) =>
      typeof v === 'bigint'    ? v.toString() + 'n' :
      v instanceof Uint8Array  ? `Uint8Array(${v.length})` : v
    , 2))

    return provider.signAndBroadcastInteraction(interactionParams)
  }, [address, p2trAddress])

  // ── Public: send BTC ───────────────────────────────────────────────────
  const sendBitcoin = useCallback(async (fundingParams) => {
    const provider = providerRef.current ?? getProvider()

    if (!provider) throw new Error('OP_Wallet not connected')
    if (!address)  throw new Error('No account connected')

    return provider.sendBitcoin(fundingParams)
  }, [address])

  return {
    // State
    address,       // OP_NET account address (opt1...)
    p2trAddress,   // Bitcoin Taproot address (tb1p... / bc1p...) — use for `from`
    publicKey,
    network,
    balance,
    isConnected:  !!address,
    isConnecting,
    error,

    // Actions
    connect,
    disconnect,
    signAndBroadcast,
    sendBitcoin,
  }
}
