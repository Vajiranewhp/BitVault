/**
 * WinnerBoard — Displays real WinnerDeclared events from the BitVault contract.
 *
 * Data source: useContractData() → winners[] fetched via btc_call
 *   to getRecentWinners(uint256) on the deployed OP_NET contract.
 *
 * If no winners exist on-chain, shows an empty state. Zero hardcoded data.
 */

import React from 'react'
import { useContractData } from '../hooks/useContractData'
import { satsToBTC }       from '../lib/bitvault'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function shortAddr(addr) {
  if (!addr || addr.length < 10) return addr ?? '—'
  return `${addr.slice(0, 8)}…${addr.slice(-6)}`
}

function RankBadge({ rank }) {
  const RANK_STYLES = {
    1: { bg: 'bg-yellow-500/10',  border: 'border-yellow-500/30', fill: '#FFD700' },
    2: { bg: 'bg-slate-400/10',   border: 'border-slate-400/30',  fill: '#C0C0C0' },
    3: { bg: 'bg-orange-600/10',  border: 'border-orange-600/30', fill: '#CD7F32' },
  }
  const style = RANK_STYLES[rank]

  if (!style) {
    return (
      <div className="w-7 h-7 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-xs font-bold text-white/40">
        {rank}
      </div>
    )
  }
  return (
    <div className={`w-7 h-7 rounded-full ${style.bg} border ${style.border} flex items-center justify-center`}>
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill={style.fill}>
        <path d="M2 19h20v2H2v-2zM3 14l4-8 5 5 4-7 4 8H3z"/>
      </svg>
    </div>
  )
}

// ─── Skeleton row ─────────────────────────────────────────────────────────────

function SkeletonRow() {
  return (
    <div className="grid grid-cols-[2rem_1fr_auto] sm:grid-cols-[2rem_1fr_auto_auto] gap-4 items-center px-5 py-4 rounded-xl border border-white/5 bg-dark-800/40">
      <div className="w-7 h-7 rounded-full bg-white/5 animate-pulse" />
      <div className="h-4 rounded bg-white/5 animate-pulse w-40" />
      <div className="h-4 rounded bg-white/5 animate-pulse w-20" />
      <div className="hidden sm:block h-4 rounded bg-white/5 animate-pulse w-16" />
    </div>
  )
}

// ─── Empty state ──────────────────────────────────────────────────────────────

function EmptyState({ isContractConfigured }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="relative mb-6">
        <div className="absolute inset-0 rounded-full blur-2xl opacity-30"
          style={{ background: 'radial-gradient(circle, #BF00FF, #00F5FF)' }} />
        <div className="relative w-16 h-16 rounded-full glass-card border border-white/10 flex items-center justify-center">
          <svg className="w-8 h-8 text-white/20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
          </svg>
        </div>
      </div>
      <p className="text-white/40 font-semibold mb-2">
        {isContractConfigured ? 'No winners yet' : 'Contract not deployed'}
      </p>
      <p className="text-white/25 text-sm max-w-xs">
        {isContractConfigured
          ? 'The first prize draw hasn\'t happened yet. Deposit BTC to enter!'
          : 'Set VITE_BITVAULT_CONTRACT_ADDRESS to see live winners from the blockchain.'}
      </p>
    </div>
  )
}

// ─── Winner Row ───────────────────────────────────────────────────────────────

const ACCENT_COLORS = ['#00F5FF', '#BF00FF', '#FF00C8', '#00FF94', '#FFD700']

function WinnerRow({ winner, index }) {
  const rank    = index + 1
  const btc     = satsToBTC(winner.amount)
  const accent  = ACCENT_COLORS[index % ACCENT_COLORS.length]
  const initials = winner.address.replace('0x', '').slice(0, 2).toUpperCase()

  return (
    <div className="relative grid grid-cols-[2rem_1fr_auto] sm:grid-cols-[2rem_1fr_auto_auto] gap-4 items-center px-5 py-4 rounded-xl border border-white/5 bg-dark-800/40 hover:bg-dark-700/40 hover:border-white/10 transition-all duration-200">
      <RankBadge rank={rank} />

      {/* Address + avatar */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="hidden sm:flex w-8 h-8 rounded-full items-center justify-center text-xs font-black shrink-0"
          style={{
            background: `linear-gradient(135deg, ${accent}33, ${accent}11)`,
            border: `1px solid ${accent}44`,
            color: accent,
          }}>
          {initials}
        </div>
        <span className="font-mono text-sm text-white/80 truncate">{shortAddr(winner.address)}</span>
      </div>

      {/* Amount */}
      <span className="text-right font-black text-white text-sm font-mono">
        ₿ {parseFloat(btc).toFixed(6)}
      </span>

      {/* BTC badge */}
      <div className="hidden sm:flex items-center gap-1 px-2 py-1 rounded-lg bg-orange-500/10 border border-orange-500/30">
        <svg className="w-3 h-3 text-orange-400" viewBox="0 0 24 24" fill="currentColor">
          <path d="M23.638 14.904c-1.602 6.43-8.113 10.34-14.542 8.736C2.67 22.05-1.244 15.525.362 9.105 1.962 2.67 8.475-1.243 14.9.358c6.43 1.605 10.342 8.115 8.738 14.548v-.002zm-6.35-4.613c.24-1.59-.974-2.45-2.64-3.03l.54-2.153-1.315-.33-.525 2.107c-.345-.087-.705-.167-1.064-.25l.526-2.127-1.32-.33-.54 2.165c-.285-.067-.565-.132-.84-.2l-1.815-.45-.35 1.407s.975.225.955.236c.535.136.63.486.615.766l-1.477 5.92c-.075.166-.24.406-.614.314.015.02-.96-.24-.96-.24l-.66 1.51 1.71.426.93.242-.54 2.19 1.32.327.54-2.17c.36.1.705.19 1.05.273l-.51 2.154 1.32.33.545-2.19c2.24.427 3.93.257 4.64-1.774.57-1.637-.03-2.58-1.217-3.196.854-.193 1.5-.76 1.68-1.93h.01zm-3.01 4.22c-.404 1.64-3.157.75-4.05.53l.72-2.9c.896.23 3.757.67 3.33 2.37zm.41-4.24c-.37 1.49-2.662.735-3.405.55l.654-2.64c.744.18 3.137.524 2.75 2.084v.006z"/>
        </svg>
        <span className="text-orange-400 font-bold text-xs">BTC</span>
      </div>
    </div>
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function WinnerBoard() {
  const {
    winners,
    totalWinners,
    tvl,
    prizePool,
    loading,
    isContractConfigured,
  } = useContractData()

  const totalPaidBTC = tvl != null && prizePool != null
    ? (parseFloat(satsToBTC(tvl)) + parseFloat(satsToBTC(prizePool))).toFixed(4)
    : null

  return (
    <section id="winners" className="relative py-20 px-6">
      {/* Ambient */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
        <div className="w-[600px] h-[400px] rounded-full blur-3xl opacity-10"
          style={{ background: 'radial-gradient(ellipse, #BF00FF 0%, transparent 70%)' }} />
      </div>

      <div className="max-w-4xl mx-auto relative">

        {/* Header */}
        <div className="text-center mb-12">
          <p className="text-neon-purple text-xs font-bold tracking-widest uppercase mb-3">
            Verified On-Chain · OP_NET Bitcoin L1
          </p>
          <h2 className="text-4xl font-black text-white">
            Recent <span className="text-shimmer">Lucky Winners</span>
          </h2>
          <p className="text-white/40 text-sm mt-3">
            Every winner is a real on-chain transaction. No trust required.
          </p>
        </div>

        {/* Table header */}
        {(loading || winners.length > 0) && (
          <div className="hidden sm:grid grid-cols-[2rem_1fr_auto_auto] gap-4 px-5 mb-3 text-xs font-bold text-white/30 uppercase tracking-widest">
            <span>#</span>
            <span>Winner Address</span>
            <span className="text-right">Prize Won</span>
            <span className="text-right">Asset</span>
          </div>
        )}

        {/* Rows */}
        <div className="space-y-3">
          {loading ? (
            Array.from({ length: 5 }).map((_, i) => <SkeletonRow key={i} />)
          ) : winners.length > 0 ? (
            winners.map((w, i) => (
              <WinnerRow key={`${w.address}-${i}`} winner={w} index={i} />
            ))
          ) : (
            <EmptyState isContractConfigured={isContractConfigured} />
          )}
        </div>

        {/* View all link — only show when there are real winners */}
        {!loading && winners.length > 0 && (
          <div className="mt-8 text-center">
            <button className="inline-flex items-center gap-2 text-sm text-neon-cyan/70 hover:text-neon-cyan transition-colors duration-200 font-semibold">
              View all winners on-chain
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M5 12h14M12 5l7 7-7 7" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </button>
          </div>
        )}

        {/* Live protocol stats — all on-chain, no hardcoded values */}
        <div className="mt-10 rounded-2xl p-6 glass-card border border-neon-purple/20 grid grid-cols-3 divide-x divide-white/5 text-center"
          style={{ boxShadow: '0 0 40px #BF00FF18' }}>
          {[
            {
              label: 'Total Prizes Paid',
              value: loading ? '…' : totalPaidBTC != null ? `₿ ${totalPaidBTC}` : '₿ 0.0000',
            },
            {
              label: 'Winners On-Chain',
              value: loading ? '…' : totalWinners != null ? totalWinners.toLocaleString() : '0',
            },
            {
              label: 'Largest Win Ever',
              value: loading ? '…' : (
                winners.length > 0
                  ? `₿ ${parseFloat(satsToBTC(
                      winners.reduce((max, w) => w.amount > max ? w.amount : max, 0n)
                    )).toFixed(4)}`
                  : '₿ 0.0000'
              ),
            },
          ].map((s) => (
            <div key={s.label} className="px-4">
              <p className="text-2xl font-black text-white font-mono">{s.value}</p>
              <p className="text-xs text-white/40 mt-1">{s.label}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
