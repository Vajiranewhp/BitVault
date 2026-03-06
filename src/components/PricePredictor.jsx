import React, { useState, useEffect, useCallback } from 'react'
import {
  PREDICTOR_NETWORK,
  FIXED_BET_SATS,
  getPredictorAddressError,
  buildPlaceBetParams,
  validateBetBalance,
} from '../lib/predictor'
import { fetchContractSecret } from '../lib/opnet-rpc'

const FIXED_BET_BTC = '0.0001'

// ─── Countdown to next midnight ───────────────────────────────────────────────
function useCountdownToMidnight() {
  const [timeLeft, setTimeLeft] = useState({ h: '00', m: '00', s: '00' })

  useEffect(() => {
    const tick = () => {
      const now      = new Date()
      const midnight = new Date()
      midnight.setHours(24, 0, 0, 0)
      const diff = midnight - now
      setTimeLeft({
        h: String(Math.floor(diff / 3_600_000)).padStart(2, '0'),
        m: String(Math.floor((diff % 3_600_000) / 60_000)).padStart(2, '0'),
        s: String(Math.floor((diff % 60_000) / 1_000)).padStart(2, '0'),
      })
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [])

  return timeLeft
}

// ─── Square data — NO mock data; populated from contract reads only ───────────
// DO NOT seed this with fake entries. Grid starts fully empty.
const EMPTY_SQUARES = {} // { [squareNum]: { participants: number } }

// ─── Single square cell ───────────────────────────────────────────────────────
function Square({ num, isSelected, participants, isConnected, onClick }) {
  const label     = String(num).padStart(2, '0')
  const hasBets   = participants > 0
  const baseStyle = 'relative aspect-square rounded flex flex-col items-center justify-center font-mono transition-all duration-150 select-none'

  let colorStyle
  if (isSelected && hasBets) {
    colorStyle = 'bg-neon-cyan/40 border-2 border-neon-cyan text-neon-cyan shadow-[0_0_14px_#00F5FF]'
  } else if (isSelected) {
    colorStyle = 'bg-neon-cyan/25 border-2 border-neon-cyan text-neon-cyan shadow-[0_0_12px_#00F5FF]'
  } else if (hasBets) {
    colorStyle = 'bg-emerald-900/70 border border-emerald-500/60 text-emerald-300'
  } else {
    colorStyle = 'bg-green-950/60 border border-green-800/40 text-green-500'
  }

  const cursor = isConnected ? 'cursor-pointer hover:scale-110 active:scale-95' : 'cursor-not-allowed opacity-50'

  return (
    <button
      onClick={onClick}
      disabled={!isConnected}
      className={`${baseStyle} ${colorStyle} ${cursor}`}
      title={`Square ${label}${participants ? ` — ${participants} bet${participants > 1 ? 's' : ''}` : ''}`}
    >
      <span className="text-[10px] sm:text-xs font-bold leading-none">{label}</span>
      {hasBets && (
        <span className={`text-[8px] sm:text-[9px] leading-none mt-0.5 ${isSelected ? 'text-white/70' : 'text-emerald-400/80'}`}>
          {participants}
        </span>
      )}
    </button>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────
export default function PricePredictor({ wallet }) {
  const [selected, setSelected]     = useState(new Set())
  const [squareData]                 = useState(EMPTY_SQUARES)
  const [txStatus, setTxStatus]      = useState(null) // null | 'pending' | 'success'
  const [txError, setTxError]        = useState(null)
  const [txId, setTxId]              = useState(null)
  const { h, m, s }                  = useCountdownToMidnight()
  const isConnected    = !!wallet?.address
  const contractError  = getPredictorAddressError()  // null when contract is deployed

  const toggle = useCallback((n) => {
    if (!isConnected) return
    setSelected(prev => {
      const next = new Set(prev)
      next.has(n) ? next.delete(n) : next.add(n)
      return next
    })
  }, [isConnected])

  // Total prize pool across all squares (mock: sum all bets)
  const totalParticipants = Object.values(squareData).reduce((s, d) => s + d.participants, 0)
  const prizePoolSats     = BigInt(totalParticipants) * FIXED_BET_SATS
  const prizePoolBTC      = (Number(prizePoolSats) / 1e8).toFixed(8)

  const totalBetSats = BigInt(selected.size) * FIXED_BET_SATS
  const totalBetBTC  = (Number(totalBetSats) / 1e8).toFixed(8)

  const sortedSelected = [...selected].sort((a, b) => a - b)

  const handlePlaceBet = async () => {
    if (selected.size === 0 || !isConnected) return
    if (contractError) { setTxError(contractError); return }

    const balanceErr = validateBetBalance(selected.size, wallet.balance?.confirmed ?? 0n)
    if (balanceErr) { setTxError(balanceErr); return }

    setTxStatus('pending')
    setTxError(null)

    try {
      const squares = [...selected].sort((a, b) => a - b)

      console.log('[Predictor] Fetching contract secret…')
      const contractSecret = await fetchContractSecret(
        import.meta.env.VITE_PREDICTOR_CONTRACT_ADDRESS,
        PREDICTOR_NETWORK,
      )
      console.log('[Predictor] contractSecret:', contractSecret ? 'ok' : 'null (falling back)')

      const params = buildPlaceBetParams(squares, wallet.address, contractSecret)
      console.log('[Predictor] placeBet params:', {
        from:     params.from,
        to:       params.to,
        squares,
        totalBTC: (Number(BigInt(squares.length) * FIXED_BET_SATS) / 1e8).toFixed(8),
      })

      const result = await wallet.signAndBroadcast(params)

      // result = [BroadcastedTx, BroadcastedTx, UTXO[], txId]
      const id = Array.isArray(result)
        ? (result[3] ?? result[0]?.txId ?? result[0]?.id ?? 'confirmed')
        : result?.txId ?? 'confirmed'

      console.log('[Predictor] tx broadcast:', id)
      setTxId(id)
      setTxStatus('success')
    } catch (err) {
      console.error('[Predictor] placeBet error:', err)
      setTxError(err?.message ?? 'Transaction failed. Check OP_Wallet for details.')
      setTxStatus(null)
    }
  }

  // Auto-clear success state after 8 s (keep txId visible a bit longer)
  useEffect(() => {
    if (txStatus !== 'success') return
    const id = setTimeout(() => { setTxStatus(null); setSelected(new Set()); setTxId(null) }, 8000)
    return () => clearTimeout(id)
  }, [txStatus])

  return (
    <section className="px-4 pt-36 pb-16">
      <div className="max-w-5xl mx-auto space-y-6">

        {/* ── Header ── */}
        <div className="text-center">
          <h2 className="text-4xl font-extrabold text-white [text-shadow:0_0_24px_#00F5FF,0_0_48px_#00F5FF66] tracking-tight mb-2">
            BTC Price Predictor
          </h2>
          <p className="text-gray-400 text-sm">
            Pick any squares • Winner = last 2 digits of BTC price at midnight
          </p>
        </div>

        {/* ── Stats row ── */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {/* Countdown */}
          <div className="glass-card p-4 text-center border-glow-cyan">
            <p className="text-[10px] uppercase tracking-widest text-gray-400 mb-2">Draw In</p>
            <div className="flex items-center justify-center gap-1 font-mono">
              {[h, m, s].map((unit, i) => (
                <React.Fragment key={i}>
                  <div className="bg-dark-800/80 rounded px-2 py-1">
                    <span className="text-2xl font-bold text-neon-cyan">{unit}</span>
                  </div>
                  {i < 2 && <span className="text-neon-cyan/60 text-xl font-bold">:</span>}
                </React.Fragment>
              ))}
            </div>
          </div>

          {/* Prize Pool */}
          <div className="glass-card p-4 text-center">
            <p className="text-[10px] uppercase tracking-widest text-gray-400 mb-2">Prize Pool</p>
            <p className="text-2xl font-mono font-bold text-neon-purple">₿ {prizePoolBTC}</p>
            <p className="text-xs text-gray-500 mt-1">{totalParticipants} total bets placed</p>
          </div>

          {/* Bet rate */}
          <div className="glass-card p-4 text-center border-glow-purple">
            <p className="text-[10px] uppercase tracking-widest text-gray-400 mb-2">Cost / Square</p>
            <p className="text-2xl font-mono font-bold text-orange-400">₿ {FIXED_BET_BTC}</p>
            <p className="text-xs text-gray-500 mt-1">10,000 sats • fixed rate</p>
          </div>
        </div>

        {/* ── Contract not deployed banner ── */}
        {contractError && (
          <div className="p-3 rounded-lg bg-orange-500/10 border border-orange-500/30 text-orange-400 text-sm text-center">
            ⚠ {contractError}
          </div>
        )}

        {/* ── Wallet not connected notice ── */}
        {!isConnected && (
          <div className="p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/30 text-yellow-400 text-sm text-center">
            Connect your OP_Wallet to place bets on squares
          </div>
        )}

        {/* ── 10×10 Grid ── */}
        <div className="glass-card p-4">
          <div className="grid grid-cols-10 gap-1">
            {Array.from({ length: 100 }, (_, i) => (
              <Square
                key={i}
                num={i}
                isSelected={selected.has(i)}
                participants={squareData[i]?.participants ?? 0}
                isConnected={isConnected}
                onClick={() => toggle(i)}
              />
            ))}
          </div>

          {/* Legend */}
          <div className="flex flex-wrap gap-x-5 gap-y-1 mt-4 text-xs text-gray-500 justify-center">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-green-950/60 border border-green-800/40 inline-block" />
              Empty
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-emerald-900/70 border border-emerald-500/60 inline-block" />
              Has bets (# = count)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-neon-cyan/25 border-2 border-neon-cyan inline-block" />
              Your picks
            </span>
          </div>
        </div>

        {/* ── Bet Summary (only when connected) ── */}
        {isConnected && (
          <div className="glass-card p-5 border-glow-purple">

            {/* Success banner */}
            {txStatus === 'success' && (
              <div className="mb-4 p-4 rounded-lg bg-green-500/10 border border-green-500/30 text-green-400 text-sm text-center space-y-1">
                <p className="font-bold text-base">✓ Bets broadcast to Bitcoin testnet!</p>
                <p className="text-green-500/80">Good luck at midnight.</p>
                {txId && (
                  <p className="font-mono text-xs text-green-600 break-all">tx: {txId}</p>
                )}
              </div>
            )}

            {txError && (
              <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm text-center">
                {txError}
              </div>
            )}

            <div className="flex flex-wrap items-start justify-between gap-4">

              {/* Selected squares chips */}
              <div className="flex-1 min-w-0">
                <p className="text-gray-400 text-xs uppercase tracking-wider mb-2">Your Picks</p>
                {selected.size === 0 ? (
                  <p className="text-gray-600 text-sm italic">Click squares in the grid above…</p>
                ) : (
                  <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto pr-1">
                    {sortedSelected.map(n => (
                      <button
                        key={n}
                        onClick={() => toggle(n)}
                        className="px-1.5 py-0.5 rounded bg-neon-cyan/20 border border-neon-cyan/50 text-neon-cyan font-mono text-xs hover:bg-red-500/20 hover:border-red-500/50 hover:text-red-400 transition-colors"
                        title="Click to remove"
                      >
                        {String(n).padStart(2, '0')}
                      </button>
                    ))}
                  </div>
                )}
                {selected.size > 0 && (
                  <button
                    onClick={() => setSelected(new Set())}
                    className="mt-2 text-xs text-gray-600 hover:text-red-400 transition-colors"
                  >
                    Clear all
                  </button>
                )}
              </div>

              {/* Total + confirm */}
              <div className="flex flex-col items-end gap-3 shrink-0">
                <div className="text-right">
                  <p className="text-gray-400 text-xs uppercase tracking-wider">Total Bet</p>
                  <p className="text-3xl font-mono font-bold text-neon-cyan">₿ {totalBetBTC}</p>
                  <p className="text-xs text-gray-500">
                    {selected.size} square{selected.size !== 1 ? 's' : ''} × {FIXED_BET_BTC} BTC
                  </p>
                </div>

                <button
                  onClick={handlePlaceBet}
                  disabled={selected.size === 0 || txStatus === 'pending' || !!contractError}
                  className={`
                    px-8 py-3 rounded-xl font-bold text-base transition-all duration-200
                    ${selected.size > 0 && txStatus !== 'pending' && !contractError
                      ? 'bg-neon-purple/20 border-2 border-neon-purple text-neon-purple hover:bg-neon-purple/30 hover:shadow-[0_0_24px_#BF00FF] active:scale-95'
                      : 'bg-gray-800/60 border border-gray-700 text-gray-600 cursor-not-allowed'
                    }
                  `}
                >
                  {txStatus === 'pending' ? (
                    <span className="flex items-center gap-2">
                      <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                      </svg>
                      Broadcasting…
                    </span>
                  ) : 'Place Bet'}
                </button>
              </div>
            </div>

            {/* How winnings are split */}
            {selected.size > 0 && (
              <div className="mt-4 pt-4 border-t border-white/5 text-xs text-gray-500">
                <span className="text-gray-400">How it works: </span>
                If the BTC price ends in{' '}
                {sortedSelected.length <= 3
                  ? sortedSelected.map(n => <strong key={n} className="text-neon-cyan">{String(n).padStart(2,'0')}</strong>).reduce((a,b) => [a, ', ', b])
                  : <><strong className="text-neon-cyan">{sortedSelected.length} numbers</strong></>
                }
                {' '}at midnight, you share the entire prize pool equally with other winners on that square.
              </div>
            )}
          </div>
        )}

        {/* ── How to play ── */}
        <div className="glass-card p-5 text-sm text-gray-400 space-y-2">
          <p className="font-semibold text-white text-base mb-3">How to Play</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              ['1. Connect Wallet', 'Open OP_Wallet and connect to activate the grid.'],
              ['2. Pick Your Squares', 'Click any of the 100 squares (00–99) to bet on them.'],
              ['3. Pay Fixed Rate', `Each square costs exactly ₿ ${FIXED_BET_BTC} (10,000 sats).`],
              ['4. Win at Midnight', 'The last 2 digits of the BTC price at 00:00 UTC decide the winner. Prize pool is split among all holders of the winning square.'],
            ].map(([title, desc]) => (
              <div key={title} className="flex gap-3">
                <span className="text-neon-purple font-bold shrink-0">{title.split('.')[0]}.</span>
                <div>
                  <p className="text-white/80 font-medium">{title.split('. ')[1]}</p>
                  <p className="text-gray-500 text-xs mt-0.5">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

      </div>
    </section>
  )
}
