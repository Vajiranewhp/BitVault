import React from 'react'

export default function Footer() {
  return (
    <footer className="relative border-t border-white/5 py-14 px-6">
      <div className="max-w-7xl mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-10 mb-12">
          {/* Brand */}
          <div>
            <div className="flex items-center gap-2 mb-4">
              <div className="w-8 h-8 rounded-lg border border-neon-cyan/40 bg-dark-800 flex items-center justify-center">
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none">
                  <rect x="3" y="11" width="18" height="11" rx="2" stroke="#00F5FF" strokeWidth="1.5"/>
                  <path d="M7 11V7a5 5 0 0110 0v4" stroke="#BF00FF" strokeWidth="1.5" strokeLinecap="round"/>
                  <circle cx="12" cy="16" r="1.5" fill="#00F5FF"/>
                </svg>
              </div>
              <span className="font-bold text-white">Bit<span className="text-neon-cyan">Vault</span></span>
            </div>
            <p className="text-sm text-white/40 leading-relaxed">
              The premium DeFi prize savings protocol. Save big, win bigger — every day.
            </p>
          </div>

          {/* Links */}
          {[
            { heading: 'Protocol', links: ['How It Works', 'Prize Draws', 'Tokenomics', 'Governance'] },
            { heading: 'Developers', links: ['Documentation', 'Smart Contracts', 'Bug Bounty', 'GitHub'] },
            { heading: 'Community', links: ['Discord', 'Twitter / X', 'Medium', 'Telegram'] },
          ].map((col) => (
            <div key={col.heading}>
              <h4 className="text-xs font-bold text-white/50 uppercase tracking-widest mb-4">{col.heading}</h4>
              <ul className="space-y-3">
                {col.links.map((link) => (
                  <li key={link}>
                    <a href="#" className="text-sm text-white/40 hover:text-neon-cyan transition-colors duration-200">
                      {link}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Bottom bar */}
        <div className="border-t border-white/5 pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-white/30">
          <span>© 2026 BitVault Protocol. All rights reserved.</span>
          <div className="flex gap-5">
            {['Privacy Policy', 'Terms of Service', 'Audit Reports'].map((l) => (
              <a key={l} href="#" className="hover:text-white/60 transition-colors">{l}</a>
            ))}
          </div>
        </div>
      </div>
    </footer>
  )
}
