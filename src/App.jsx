import React, { useState } from 'react'
import { useOPWallet } from './hooks/useOPWallet'
import Navbar          from './components/Navbar'
import Hero            from './components/Hero'
import StatsCards      from './components/StatsCards'
import ActionArea      from './components/ActionArea'
import WinnerBoard     from './components/WinnerBoard'
import PricePredictor  from './components/PricePredictor'
import Footer          from './components/Footer'

const TABS = [
  { id: 'vault',     label: 'Save & Win',       icon: '🏦' },
  { id: 'predictor', label: 'Price Predictor',   icon: '🎯' },
]

export default function App() {
  const wallet       = useOPWallet()
  const [tab, setTab] = useState('vault')

  return (
    <div className="min-h-screen bg-dark-900 text-white font-sans">
      <Navbar wallet={wallet} />

      {/* ── Tab Bar ── */}
      <div className="sticky top-[64px] z-30 bg-dark-900/80 backdrop-blur-md border-b border-white/5">
        <div className="max-w-5xl mx-auto px-4 flex gap-1 py-2">
          {TABS.map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`
                flex items-center gap-2 px-5 py-2 rounded-lg font-semibold text-sm transition-all duration-200
                ${tab === t.id
                  ? 'bg-neon-cyan/15 border border-neon-cyan/50 text-neon-cyan shadow-[0_0_12px_#00F5FF33]'
                  : 'text-gray-500 hover:text-gray-300 hover:bg-white/5 border border-transparent'
                }
              `}
            >
              <span>{t.icon}</span>
              <span>{t.label}</span>
              {t.id === 'predictor' && (
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-neon-purple/30 text-neon-purple border border-neon-purple/40 uppercase tracking-wider">
                  New
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <main>
        {/* Both tabs stay mounted — CSS hidden keeps state alive on tab switch */}
        <div className={tab === 'vault' ? undefined : 'hidden'}>
          <Hero        wallet={wallet} />
          <StatsCards  wallet={wallet} />
          <ActionArea  wallet={wallet} />
          <WinnerBoard />
        </div>
        <div className={tab === 'predictor' ? undefined : 'hidden'}>
          <PricePredictor wallet={wallet} />
        </div>
      </main>

      <Footer />
    </div>
  )
}
