/**
 * useContractData — Polls live BitVault contract state from OP_NET.
 *
 * Contract read functions called (via btc_call):
 *   totalValueLocked()            → uint256 satoshis
 *   prizePool()                   → uint256 satoshis
 *   totalWinners()                → uint256
 *   activeSavers()                → uint256
 *   currentAPY()                  → uint256 (basis points, divide by 100 for %)
 *   getRecentWinners(uint256)     → Winner[]  (address, amount pairs)
 *
 * All calls fail gracefully: if the contract address is a placeholder
 * or the network is unreachable, every value falls back to 0 / empty.
 */

import { useState, useEffect, useCallback, useRef } from 'react'
import {
  callContract,
  encodeCall,
  encodeCallUint256,
  decodeUint256,
  decodeWinnerArray,
} from '../lib/opnet-rpc'
import { BITVAULT_CONTRACT_ADDRESS, BITVAULT_NETWORK, satsToBTC } from '../lib/bitvault'

// ─── Contract function signatures ────────────────────────────────────────────
// These must match exactly what is defined in the deployed BitVault contract.

const SIG = {
  totalValueLocked:  'totalValueLocked()',
  prizePool:         'prizePool()',
  totalWinners:      'totalWinners()',
  activeSavers:      'activeSavers()',
  currentAPY:        'currentAPY()',
  getRecentWinners:  'getRecentWinners(uint256)',
}

const POLL_INTERVAL_MS = 30_000   // refresh every 30 seconds
const WINNERS_TO_FETCH = 10

const PLACEHOLDER = 'REPLACE_WITH_DEPLOYED_CONTRACT_ADDRESS'

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useContractData() {
  const [tvl,          setTvl]          = useState(null)   // BigInt sats
  const [prizePool,    setPrizePool]    = useState(null)   // BigInt sats
  const [totalWinners, setTotalWinners] = useState(null)   // number
  const [activeSavers, setActiveSavers] = useState(null)   // number
  const [apy,          setApy]          = useState(null)   // string e.g. "7.20"
  const [winners,      setWinners]      = useState([])     // Winner[]
  const [loading,      setLoading]      = useState(true)
  const [error,        setError]        = useState(null)
  const [lastUpdated,  setLastUpdated]  = useState(null)

  const timerRef = useRef(null)

  const isContractConfigured = useCallback(() => {
    return (
      BITVAULT_CONTRACT_ADDRESS &&
      BITVAULT_CONTRACT_ADDRESS !== PLACEHOLDER
    )
  }, [])

  const fetchAll = useCallback(async () => {
    if (!isContractConfigured()) {
      // Contract not deployed yet — show zeros, no error
      setTvl(0n)
      setPrizePool(0n)
      setTotalWinners(0)
      setActiveSavers(0)
      setApy('0.00')
      setWinners([])
      setLoading(false)
      setError(null)
      return
    }

    const addr = BITVAULT_CONTRACT_ADDRESS
    const net  = BITVAULT_NETWORK

    try {
      // Fire all read calls in parallel
      const [tvlHex, prizeHex, winnersHex, saversHex, apyHex, recentHex] =
        await Promise.all([
          callContract(addr, encodeCall(SIG.totalValueLocked),  net),
          callContract(addr, encodeCall(SIG.prizePool),          net),
          callContract(addr, encodeCall(SIG.totalWinners),       net),
          callContract(addr, encodeCall(SIG.activeSavers),       net),
          callContract(addr, encodeCall(SIG.currentAPY),         net),
          callContract(addr, encodeCallUint256(SIG.getRecentWinners, WINNERS_TO_FETCH), net),
        ])

      setTvl(decodeUint256(tvlHex))
      setPrizePool(decodeUint256(prizeHex))
      setTotalWinners(Number(decodeUint256(winnersHex)))
      setActiveSavers(Number(decodeUint256(saversHex)))

      // APY is in basis points (e.g. 720 = 7.20%)
      const apyBps = Number(decodeUint256(apyHex))
      setApy(apyBps > 0 ? (apyBps / 100).toFixed(2) : '0.00')

      setWinners(decodeWinnerArray(recentHex))
      setLastUpdated(new Date())
      setError(null)
    } catch (err) {
      console.warn('[BitVault] Contract fetch error:', err)
      setError('Could not reach OP_NET. Retrying…')
    } finally {
      setLoading(false)
    }
  }, [isContractConfigured])

  // Initial fetch + polling
  useEffect(() => {
    fetchAll()
    timerRef.current = setInterval(fetchAll, POLL_INTERVAL_MS)
    return () => clearInterval(timerRef.current)
  }, [fetchAll])

  return {
    tvl,           // BigInt | null
    prizePool,     // BigInt | null
    totalWinners,  // number | null
    activeSavers,  // number | null
    apy,           // string | null
    winners,       // { address: string, amount: BigInt }[]
    loading,
    error,
    lastUpdated,
    isContractConfigured: isContractConfigured(),
    // Formatted convenience values
    tvlBTC:       tvl       != null ? satsToBTC(tvl)       : null,
    prizePoolBTC: prizePool != null ? satsToBTC(prizePool) : null,
  }
}
