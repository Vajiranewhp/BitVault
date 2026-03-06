import React from 'react'

export default function Hero({ wallet }) {
  const { connect, isConnected, isConnecting, address, error } = wallet

  const shortAddr = address
    ? `${address.slice(0, 6)}…${address.slice(-4)}`
    : null

  return (
    <section className="relative min-h-screen flex flex-col items-center justify-center text-center px-6 overflow-hidden">

      {/* Background orbs */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-40 -left-40 w-[600px] h-[600px] rounded-full opacity-20 blur-3xl"
          style={{ background: 'radial-gradient(circle, #BF00FF 0%, transparent 70%)' }} />
        <div className="absolute -bottom-40 -right-40 w-[600px] h-[600px] rounded-full opacity-20 blur-3xl"
          style={{ background: 'radial-gradient(circle, #00F5FF 0%, transparent 70%)' }} />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[400px] h-[400px] rounded-full opacity-10 blur-3xl"
          style={{ background: 'radial-gradient(circle, #BF00FF 0%, #00F5FF 100%)' }} />
      </div>

      {/* Grid overlay */}
      <div className="pointer-events-none absolute inset-0 bg-grid opacity-40" />

      {/* Floating vault icon */}
      <div className="relative mb-8 animate-float">
        <div className="absolute inset-0 rounded-3xl blur-2xl opacity-60"
          style={{ background: 'linear-gradient(135deg, #BF00FF, #00F5FF)' }} />
        <div className="relative w-24 h-24 rounded-3xl border border-white/10 glass-card flex items-center justify-center">
          <svg viewBox="0 0 48 48" className="w-14 h-14" fill="none">
            <rect x="6" y="22" width="36" height="22" rx="4" fill="none" stroke="#00F5FF" strokeWidth="2"/>
            <path d="M14 22V15a10 10 0 0120 0v7" stroke="#BF00FF" strokeWidth="2" strokeLinecap="round"/>
            <circle cx="24" cy="33" r="3" fill="#00F5FF"/>
            <path d="M24 36v3" stroke="#00F5FF" strokeWidth="2" strokeLinecap="round"/>
          </svg>
        </div>
      </div>

      {/* Badge */}
      <div className="mb-6 inline-flex items-center gap-2 px-4 py-2 rounded-full border border-orange-500/30 bg-orange-500/10 text-orange-400 text-xs font-semibold tracking-widest uppercase">
        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
          <path d="M23.638 14.904c-1.602 6.43-8.113 10.34-14.542 8.736C2.67 22.05-1.244 15.525.362 9.105 1.962 2.67 8.475-1.243 14.9.358c6.43 1.605 10.342 8.115 8.738 14.548v-.002zm-6.35-4.613c.24-1.59-.974-2.45-2.64-3.03l.54-2.153-1.315-.33-.525 2.107c-.345-.087-.705-.167-1.064-.25l.526-2.127-1.32-.33-.54 2.165c-.285-.067-.565-.132-.84-.2l-1.815-.45-.35 1.407s.975.225.955.236c.535.136.63.486.615.766l-1.477 5.92c-.075.166-.24.406-.614.314.015.02-.96-.24-.96-.24l-.66 1.51 1.71.426.93.242-.54 2.19 1.32.327.54-2.17c.36.1.705.19 1.05.273l-.51 2.154 1.32.33.545-2.19c2.24.427 3.93.257 4.64-1.774.57-1.637-.03-2.58-1.217-3.196.854-.193 1.5-.76 1.68-1.93h.01zm-3.01 4.22c-.404 1.64-3.157.75-4.05.53l.72-2.9c.896.23 3.757.67 3.33 2.37zm.41-4.24c-.37 1.49-2.662.735-3.405.55l.654-2.64c.744.18 3.137.524 2.75 2.084v.006z"/>
        </svg>
        Bitcoin Layer 1 · OP_NET Protocol
      </div>

      {/* Main heading */}
      <h1 className="max-w-4xl text-5xl sm:text-6xl md:text-7xl font-black leading-[1.05] tracking-tight mb-6">
        <span className="text-white">BitVault:</span>
        <br />
        <span className="text-shimmer">Save Big, Win Bigger!</span>
      </h1>

      {/* Sub-heading */}
      <p className="max-w-2xl text-lg sm:text-xl text-white/50 font-light mb-10 leading-relaxed">
        Deposit Bitcoin, earn yield, and enter daily prize draws — all on{' '}
        <span className="text-orange-400 font-medium">Bitcoin Layer 1</span> via OP_NET.
        Your principal is <span className="text-white/80 font-medium">always safe</span>,
        your upside is <span className="text-neon-purple font-medium">unlimited</span>.
      </p>

      {/* Error notice */}
      {error && (
        <div className="mb-6 max-w-md px-5 py-3 rounded-xl border border-red-500/30 bg-red-500/10 text-red-400 text-sm text-left">
          <p className="font-semibold mb-1">Connection failed</p>
          <p className="text-xs text-red-400/80 whitespace-pre-line">{error}</p>
        </div>
      )}

      {/* CTA */}
      <div className="flex flex-col sm:flex-row items-center gap-4">
        {isConnected ? (
          <div
            className="flex items-center gap-3 px-8 py-4 rounded-2xl border border-neon-cyan/40 bg-neon-cyan/10"
          >
            <svg className="w-5 h-5 text-orange-400" viewBox="0 0 24 24" fill="currentColor">
              <path d="M23.638 14.904c-1.602 6.43-8.113 10.34-14.542 8.736C2.67 22.05-1.244 15.525.362 9.105 1.962 2.67 8.475-1.243 14.9.358c6.43 1.605 10.342 8.115 8.738 14.548v-.002zm-6.35-4.613c.24-1.59-.974-2.45-2.64-3.03l.54-2.153-1.315-.33-.525 2.107c-.345-.087-.705-.167-1.064-.25l.526-2.127-1.32-.33-.54 2.165c-.285-.067-.565-.132-.84-.2l-1.815-.45-.35 1.407s.975.225.955.236c.535.136.63.486.615.766l-1.477 5.92c-.075.166-.24.406-.614.314.015.02-.96-.24-.96-.24l-.66 1.51 1.71.426.93.242-.54 2.19 1.32.327.54-2.17c.36.1.705.19 1.05.273l-.51 2.154 1.32.33.545-2.19c2.24.427 3.93.257 4.64-1.774.57-1.637-.03-2.58-1.217-3.196.854-.193 1.5-.76 1.68-1.93h.01zm-3.01 4.22c-.404 1.64-3.157.75-4.05.53l.72-2.9c.896.23 3.757.67 3.33 2.37zm.41-4.24c-.37 1.49-2.662.735-3.405.55l.654-2.64c.744.18 3.137.524 2.75 2.084v.006z"/>
            </svg>
            <div className="text-left">
              <p className="text-xs text-white/40 leading-none mb-1">Connected via OP_Wallet</p>
              <p className="font-mono text-sm font-bold text-neon-cyan">{shortAddr}</p>
            </div>
          </div>
        ) : (
          <button
            onClick={connect}
            disabled={isConnecting}
            className="group relative px-10 py-4 rounded-2xl font-bold text-lg text-dark-900 overflow-hidden transition-transform duration-200 hover:scale-105 active:scale-100 disabled:opacity-60 disabled:cursor-wait disabled:scale-100"
            style={{
              background: 'linear-gradient(135deg, #00F5FF, #BF00FF)',
              boxShadow: '0 0 40px #00F5FF44, 0 0 80px #BF00FF22',
            }}
          >
            <span className="relative z-10 flex items-center gap-2">
              {isConnecting ? (
                <>
                  <svg className="w-5 h-5 animate-spin" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
                  </svg>
                  Connecting OP_Wallet…
                </>
              ) : (
                <>
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M23.638 14.904c-1.602 6.43-8.113 10.34-14.542 8.736C2.67 22.05-1.244 15.525.362 9.105 1.962 2.67 8.475-1.243 14.9.358c6.43 1.605 10.342 8.115 8.738 14.548v-.002zm-6.35-4.613c.24-1.59-.974-2.45-2.64-3.03l.54-2.153-1.315-.33-.525 2.107c-.345-.087-.705-.167-1.064-.25l.526-2.127-1.32-.33-.54 2.165c-.285-.067-.565-.132-.84-.2l-1.815-.45-.35 1.407s.975.225.955.236c.535.136.63.486.615.766l-1.477 5.92c-.075.166-.24.406-.614.314.015.02-.96-.24-.96-.24l-.66 1.51 1.71.426.93.242-.54 2.19 1.32.327.54-2.17c.36.1.705.19 1.05.273l-.51 2.154 1.32.33.545-2.19c2.24.427 3.93.257 4.64-1.774.57-1.637-.03-2.58-1.217-3.196.854-.193 1.5-.76 1.68-1.93h.01zm-3.01 4.22c-.404 1.64-3.157.75-4.05.53l.72-2.9c.896.23 3.757.67 3.33 2.37zm.41-4.24c-.37 1.49-2.662.735-3.405.55l.654-2.64c.744.18 3.137.524 2.75 2.084v.006z"/>
                  </svg>
                  Connect OP_Wallet
                </>
              )}
            </span>
          </button>
        )}

        <button className="px-8 py-4 rounded-2xl font-semibold text-white/70 border border-white/10 hover:border-white/30 hover:text-white transition-all duration-200">
          How It Works
        </button>
      </div>

      {/* Install hint */}
      {!isConnected && !isConnecting && (
        <p className="mt-5 text-xs text-white/25">
          Need OP_Wallet?{' '}
          <a
            href="https://chromewebstore.google.com/detail/opwallet/pmbjpcmaaladnfpacpmhmnfmpklgbdjb"
            target="_blank"
            rel="noopener noreferrer"
            className="text-neon-cyan/60 underline hover:text-neon-cyan transition-colors"
          >
            Install the extension
          </a>
        </p>
      )}

      {/* Scroll hint */}
      <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 text-white/30 text-xs">
        <span>Scroll to explore</span>
        <div className="w-px h-8 bg-gradient-to-b from-white/30 to-transparent" />
      </div>
    </section>
  )
}
