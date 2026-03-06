import React, { useState, useEffect } from 'react'
import { useContractData }  from '../hooks/useContractData'
import { satsToBTC }        from '../lib/bitvault'

// ─── Countdown ────────────────────────────────────────────────────────────────

function useCountdown(h = 8, m = 45, s = 22) {
  const [time, setTime] = useState({ hours: h, minutes: m, seconds: s })
  useEffect(() => {
    const id = setInterval(() => {
      setTime((prev) => {
        let { hours, minutes, seconds } = prev
        seconds -= 1
        if (seconds < 0) { seconds = 59; minutes -= 1 }
        if (minutes < 0) { minutes = 59; hours   -= 1 }
        if (hours   < 0) { hours = 23; minutes = 59; seconds = 59 }
        return { hours, minutes, seconds }
      })
    }, 1000)
    return () => clearInterval(id)
  }, [])
  return time
}

const pad = (n) => String(n).padStart(2, '0')

// ─── Skeleton shimmer (loading state) ────────────────────────────────────────

function Skeleton({ className = '' }) {
  return (
    <div className={`rounded-lg bg-white/5 animate-pulse ${className}`} />
  )
}

// ─── Stat Card ────────────────────────────────────────────────────────────────

function StatCard({ icon, label, value, sub, color, glowClass, loading }) {
  return (
    <div className={`relative group rounded-2xl p-6 glass-card transition-transform duration-300 hover:-translate-y-1 overflow-hidden ${glowClass}`}>
      <div className="absolute top-0 right-0 w-24 h-24 rounded-bl-3xl opacity-10 blur-xl"
        style={{ background: color }} />
      <div className="mb-4 inline-flex items-center justify-center w-11 h-11 rounded-xl"
        style={{ background: `${color}22`, border: `1px solid ${color}44` }}>
        {icon}
      </div>

      {loading ? (
        <>
          <Skeleton className="h-8 w-28 mb-2" />
          <Skeleton className="h-4 w-36 mb-1" />
          <Skeleton className="h-3 w-24" />
        </>
      ) : (
        <>
          <p className="text-3xl font-black tracking-tight mb-1 font-mono" style={{ color }}>{value}</p>
          <p className="text-sm font-semibold text-white/70">{label}</p>
          {sub && <p className="mt-1 text-xs text-white/40">{sub}</p>}
        </>
      )}
    </div>
  )
}

// ─── Timer Card ───────────────────────────────────────────────────────────────

function TimerCard({ time }) {
  const blocks = [
    { label: 'Hours',   value: pad(time.hours) },
    { label: 'Minutes', value: pad(time.minutes) },
    { label: 'Seconds', value: pad(time.seconds) },
  ]
  return (
    <div className="relative group rounded-2xl p-6 glass-card border-glow-purple transition-transform duration-300 hover:-translate-y-1 overflow-hidden">
      <div className="absolute top-0 right-0 w-24 h-24 rounded-bl-3xl opacity-10 blur-xl"
        style={{ background: '#BF00FF' }} />
      <div className="mb-4 inline-flex items-center justify-center w-11 h-11 rounded-xl bg-neon-purple/20 border border-neon-purple/40">
        <svg className="w-5 h-5 text-neon-purple" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="12" cy="12" r="9"/>
          <path d="M12 7v5l3 3" strokeLinecap="round"/>
        </svg>
      </div>
      <div className="flex items-end gap-2 mb-3">
        {blocks.map((b, i) => (
          <React.Fragment key={b.label}>
            <div className="text-center">
              <div className="text-3xl font-black font-mono w-14 h-12 flex items-center justify-center rounded-xl bg-dark-700 text-neon-purple"
                style={{ textShadow: '0 0 12px #BF00FF' }}>
                {b.value}
              </div>
              <p className="text-[9px] text-white/40 mt-1 uppercase tracking-widest">{b.label}</p>
            </div>
            {i < blocks.length - 1 && (
              <span className="text-neon-purple text-2xl font-bold mb-3 leading-none animate-pulse-slow">:</span>
            )}
          </React.Fragment>
        ))}
      </div>
      <p className="text-sm font-semibold text-white/70">Next Draw Timer</p>
      <p className="mt-1 text-xs text-white/40">Daily at 00:00 UTC</p>
    </div>
  )
}

// ─── Wallet Balance Card ──────────────────────────────────────────────────────

function BalanceCard({ balance, isConnected }) {
  const confirmedBTC   = isConnected && balance?.confirmed   != null ? satsToBTC(balance.confirmed)   : null
  const unconfirmedBTC = isConnected && balance?.unconfirmed != null ? satsToBTC(balance.unconfirmed) : null

  return (
    <div className="relative rounded-2xl p-6 glass-card border-glow-cyan overflow-hidden">
      <div className="absolute top-0 right-0 w-24 h-24 rounded-bl-3xl opacity-10 blur-xl"
        style={{ background: '#00F5FF' }} />
      <div className="mb-4 inline-flex items-center justify-center w-11 h-11 rounded-xl bg-orange-500/20 border border-orange-500/40">
        <svg className="w-6 h-6 text-orange-400" viewBox="0 0 24 24" fill="currentColor">
          <path d="M23.638 14.904c-1.602 6.43-8.113 10.34-14.542 8.736C2.67 22.05-1.244 15.525.362 9.105 1.962 2.67 8.475-1.243 14.9.358c6.43 1.605 10.342 8.115 8.738 14.548v-.002zm-6.35-4.613c.24-1.59-.974-2.45-2.64-3.03l.54-2.153-1.315-.33-.525 2.107c-.345-.087-.705-.167-1.064-.25l.526-2.127-1.32-.33-.54 2.165c-.285-.067-.565-.132-.84-.2l-1.815-.45-.35 1.407s.975.225.955.236c.535.136.63.486.615.766l-1.477 5.92c-.075.166-.24.406-.614.314.015.02-.96-.24-.96-.24l-.66 1.51 1.71.426.93.242-.54 2.19 1.32.327.54-2.17c.36.1.705.19 1.05.273l-.51 2.154 1.32.33.545-2.19c2.24.427 3.93.257 4.64-1.774.57-1.637-.03-2.58-1.217-3.196.854-.193 1.5-.76 1.68-1.93h.01zm-3.01 4.22c-.404 1.64-3.157.75-4.05.53l.72-2.9c.896.23 3.757.67 3.33 2.37zm.41-4.24c-.37 1.49-2.662.735-3.405.55l.654-2.64c.744.18 3.137.524 2.75 2.084v.006z"/>
        </svg>
      </div>

      {isConnected ? (
        <>
          <p className="text-3xl font-black tracking-tight mb-1 text-neon-cyan font-mono">
            {confirmedBTC ?? (
              <span className="inline-flex gap-1 items-center text-xl text-white/30">
                <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
                </svg>
                Loading…
              </span>
            )}{' '}
            {confirmedBTC && <span className="text-xl">BTC</span>}
          </p>
          <p className="text-sm font-semibold text-white/70">Your BTC Balance</p>
          {unconfirmedBTC && parseFloat(unconfirmedBTC) > 0 && (
            <p className="mt-1 text-xs text-white/40">
              +{unconfirmedBTC} BTC unconfirmed
            </p>
          )}
        </>
      ) : (
        <>
          <p className="text-3xl font-black tracking-tight mb-1 text-white/20 font-mono">——</p>
          <p className="text-sm font-semibold text-white/50">Your BTC Balance</p>
          <p className="mt-1 text-xs text-white/30">Connect OP_Wallet to view</p>
        </>
      )}
    </div>
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function StatsCards({ wallet }) {
  const time = useCountdown(8, 45, 22)
  const { balance, isConnected } = wallet

  const {
    tvlBTC,
    prizePoolBTC,
    totalWinners,
    activeSavers,
    apy,
    loading,
    error,
    lastUpdated,
    isContractConfigured,
  } = useContractData()

  return (
    <section id="stats" className="relative py-20 px-6">
      <div className="max-w-7xl mx-auto">

        <div className="text-center mb-14">
          <p className="text-neon-cyan text-xs font-bold tracking-widest uppercase mb-3">
            Live On-Chain Data · OP_NET
          </p>
          <h2 className="text-4xl font-black text-white">
            The Numbers <span className="text-shimmer">Don't Lie</span>
          </h2>

          {/* Contract status */}
          {!isContractConfigured && (
            <p className="mt-3 inline-flex items-center gap-2 text-xs text-yellow-400/80 border border-yellow-400/20 bg-yellow-400/10 px-3 py-1.5 rounded-full">
              <span className="w-1.5 h-1.5 rounded-full bg-yellow-400 animate-pulse" />
              Contract address not set — deploy BitVault and set VITE_BITVAULT_CONTRACT_ADDRESS
            </p>
          )}
          {error && isContractConfigured && (
            <p className="mt-3 text-xs text-red-400/70">{error}</p>
          )}
          {lastUpdated && (
            <p className="mt-2 text-xs text-white/20">
              Updated {lastUpdated.toLocaleTimeString()}
            </p>
          )}
        </div>

        {/* Top row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          <StatCard
            loading={loading}
            icon={
              <svg className="w-5 h-5 text-neon-cyan" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <circle cx="12" cy="12" r="9"/>
                <path d="M12 6v6l4 2" strokeLinecap="round"/>
              </svg>
            }
            label="Total Value Locked"
            value={tvlBTC != null ? `₿ ${parseFloat(tvlBTC).toFixed(4)}` : '₿ 0.0000'}
            sub={tvlBTC != null && parseFloat(tvlBTC) === 0 ? 'Contract empty — be the first depositor!' : undefined}
            color="#00F5FF"
            glowClass="border-glow-cyan"
          />
          <StatCard
            loading={loading}
            icon={
              <svg className="w-5 h-5 text-neon-purple" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
              </svg>
            }
            label="Current Prize Pool"
            value={prizePoolBTC != null ? `₿ ${parseFloat(prizePoolBTC).toFixed(4)}` : '₿ 0.0000'}
            sub="Awarded every 24 hours"
            color="#BF00FF"
            glowClass="border-glow-purple"
          />
          <TimerCard time={time} />
        </div>

        {/* Bottom row */}
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-6">
          <BalanceCard balance={balance} isConnected={isConnected} />

          <div className="grid grid-cols-2 gap-4">
            {[
              {
                label: 'Total Winners',
                value: loading ? '…' : (totalWinners != null ? totalWinners.toLocaleString() : '0'),
              },
              {
                label: 'Current APY',
                value: loading ? '…' : (apy != null ? `${apy}%` : '—'),
              },
              {
                label: 'Active Savers',
                value: loading ? '…' : (activeSavers != null ? activeSavers.toLocaleString() : '0'),
              },
              {
                label: 'Network',
                value: 'OP_NET',
              },
            ].map((s) => (
              <div key={s.label} className="rounded-xl p-4 glass-card text-center border border-white/5">
                <p className="text-xl font-black text-white font-mono">{s.value}</p>
                <p className="text-xs text-white/40 mt-1">{s.label}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
