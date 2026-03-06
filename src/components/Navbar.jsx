import React, { useState, useEffect } from 'react'

/** Truncate a Bitcoin/OP_NET address for display */
function shortAddr(addr) {
  if (!addr) return ''
  if (addr.length <= 12) return addr
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`
}

export default function Navbar({ wallet }) {
  const [scrolled, setScrolled] = useState(false)
  const { address, isConnected, isConnecting, connect, disconnect, network } = wallet

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20)
    window.addEventListener('scroll', onScroll)
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <nav
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
        scrolled ? 'glass-card border-b border-white/10 py-3' : 'bg-transparent py-5'
      }`}
    >
      <div className="max-w-7xl mx-auto px-6 flex items-center justify-between">

        {/* ── Logo ── */}
        <div className="flex items-center gap-3">
          <div className="relative w-9 h-9">
            <div className="absolute inset-0 rounded-lg bg-neon-cyan/20 blur-md" />
            <div className="relative flex items-center justify-center w-9 h-9 rounded-lg border border-neon-cyan/40 bg-dark-800">
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none">
                <rect x="3" y="11" width="18" height="11" rx="2" stroke="#00F5FF" strokeWidth="1.5"/>
                <path d="M7 11V7a5 5 0 0110 0v4" stroke="#BF00FF" strokeWidth="1.5" strokeLinecap="round"/>
                <circle cx="12" cy="16" r="1.5" fill="#00F5FF"/>
              </svg>
            </div>
          </div>
          <span className="text-xl font-bold tracking-tight">
            <span className="text-white">Bit</span>
            <span className="text-neon-cyan text-glow-cyan">Vault</span>
          </span>
          {/* Network badge */}
          {network && (
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-orange-500/30 bg-orange-500/10 text-orange-400 text-[10px] font-bold uppercase tracking-wider">
              <span className="w-1 h-1 rounded-full bg-orange-400 animate-pulse" />
              {network}
            </span>
          )}
        </div>

        {/* ── Nav Links ── */}
        <div className="hidden md:flex items-center gap-8 text-sm font-medium text-white/60">
          {['Protocol', 'Stats', 'Winners', 'Docs'].map((link) => (
            <a
              key={link}
              href={`#${link.toLowerCase()}`}
              className="hover:text-neon-cyan transition-colors duration-200"
            >
              {link}
            </a>
          ))}
        </div>

        {/* ── Wallet Button ── */}
        {isConnected ? (
          <div className="flex items-center gap-3">
            {/* Address pill */}
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl border border-neon-cyan/30 bg-neon-cyan/10">
              {/* Bitcoin logo */}
              <svg className="w-3.5 h-3.5 text-orange-400" viewBox="0 0 24 24" fill="currentColor">
                <path d="M23.638 14.904c-1.602 6.43-8.113 10.34-14.542 8.736C2.67 22.05-1.244 15.525.362 9.105 1.962 2.67 8.475-1.243 14.9.358c6.43 1.605 10.342 8.115 8.738 14.548v-.002zm-6.35-4.613c.24-1.59-.974-2.45-2.64-3.03l.54-2.153-1.315-.33-.525 2.107c-.345-.087-.705-.167-1.064-.25l.526-2.127-1.32-.33-.54 2.165c-.285-.067-.565-.132-.84-.2l-1.815-.45-.35 1.407s.975.225.955.236c.535.136.63.486.615.766l-1.477 5.92c-.075.166-.24.406-.614.314.015.02-.96-.24-.96-.24l-.66 1.51 1.71.426.93.242-.54 2.19 1.32.327.54-2.17c.36.1.705.19 1.05.273l-.51 2.154 1.32.33.545-2.19c2.24.427 3.93.257 4.64-1.774.57-1.637-.03-2.58-1.217-3.196.854-.193 1.5-.76 1.68-1.93h.01zm-3.01 4.22c-.404 1.64-3.157.75-4.05.53l.72-2.9c.896.23 3.757.67 3.33 2.37zm.41-4.24c-.37 1.49-2.662.735-3.405.55l.654-2.64c.744.18 3.137.524 2.75 2.084v.006z"/>
              </svg>
              <span className="font-mono text-xs text-neon-cyan font-semibold">{shortAddr(address)}</span>
            </div>
            {/* Disconnect */}
            <button
              onClick={disconnect}
              className="px-4 py-2 rounded-xl text-xs font-bold text-white/40 border border-white/10 hover:border-red-500/40 hover:text-red-400 transition-all duration-200"
            >
              Disconnect
            </button>
          </div>
        ) : (
          <button
            onClick={connect}
            disabled={isConnecting}
            className="relative px-5 py-2 rounded-xl text-sm font-semibold border border-neon-cyan/40 text-neon-cyan hover:border-neon-cyan bg-neon-cyan/10 hover:bg-neon-cyan/20 transition-all duration-300 disabled:opacity-60 disabled:cursor-wait"
          >
            {isConnecting ? (
              <span className="flex items-center gap-2">
                <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
                </svg>
                Connecting…
              </span>
            ) : 'Connect OP_Wallet'}
          </button>
        )}
      </div>
    </nav>
  )
}
