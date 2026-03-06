import React, { useState, useMemo } from 'react'
import {
  buildDepositParams,
  buildWithdrawParams,
  btcToSats,
  satsToBTC,
  validateDepositAmount,
  validateWithdrawAmount,
  getContractAddressError,
  MIN_FEE_RESERVE_SATS,
  DEFAULT_FEE_RATE,
  BITVAULT_NETWORK,
  BITVAULT_CONTRACT_ADDRESS,
} from '../lib/bitvault'
import { useContractData } from '../hooks/useContractData'
import { fetchContractSecret } from '../lib/opnet-rpc'

// ─── Sub-components ───────────────────────────────────────────────────────────

function TabButton({ active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      className={`flex-1 py-3 rounded-xl text-sm font-bold transition-all duration-200 ${
        active
          ? 'bg-neon-cyan/20 text-neon-cyan border border-neon-cyan/40'
          : 'text-white/40 hover:text-white/70 border border-transparent'
      }`}
    >
      {children}
    </button>
  )
}

function BTCInput({ value, onChange, balanceBTC, maxBTC }) {
  const quickAmounts = ['25%', '50%', '75%', 'MAX']

  const applyQuick = (pct) => {
    // MAX uses the safe maximum (balance minus fee reserve), not raw balance
    const base = pct === 'MAX' ? maxBTC : balanceBTC
    if (!base) return
    const bal  = parseFloat(base)
    const mult = pct === 'MAX' ? 1 : parseFloat(pct) / 100
    onChange((bal * mult).toFixed(8))
  }

  return (
    <div className="rounded-xl border border-white/10 bg-dark-700/60 p-4 focus-within:border-neon-cyan/50 transition-colors duration-200">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs text-white/40">Amount</span>
        <span className="text-xs text-white/40">
          Balance:{' '}
          <span className="text-white/70 font-mono">
            {balanceBTC ? `${balanceBTC} BTC` : '—'}
          </span>
        </span>
      </div>

      <div className="flex items-center gap-3">
        <input
          type="number"
          min="0"
          step="0.00000001"
          placeholder="0.00000000"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="flex-1 bg-transparent text-2xl font-bold text-white placeholder-white/20 outline-none w-full font-mono"
        />
        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-500/10 border border-orange-500/30 shrink-0">
          <svg className="w-4 h-4 text-orange-400" viewBox="0 0 24 24" fill="currentColor">
            <path d="M23.638 14.904c-1.602 6.43-8.113 10.34-14.542 8.736C2.67 22.05-1.244 15.525.362 9.105 1.962 2.67 8.475-1.243 14.9.358c6.43 1.605 10.342 8.115 8.738 14.548v-.002zm-6.35-4.613c.24-1.59-.974-2.45-2.64-3.03l.54-2.153-1.315-.33-.525 2.107c-.345-.087-.705-.167-1.064-.25l.526-2.127-1.32-.33-.54 2.165c-.285-.067-.565-.132-.84-.2l-1.815-.45-.35 1.407s.975.225.955.236c.535.136.63.486.615.766l-1.477 5.92c-.075.166-.24.406-.614.314.015.02-.96-.24-.96-.24l-.66 1.51 1.71.426.93.242-.54 2.19 1.32.327.54-2.17c.36.1.705.19 1.05.273l-.51 2.154 1.32.33.545-2.19c2.24.427 3.93.257 4.64-1.774.57-1.637-.03-2.58-1.217-3.196.854-.193 1.5-.76 1.68-1.93h.01zm-3.01 4.22c-.404 1.64-3.157.75-4.05.53l.72-2.9c.896.23 3.757.67 3.33 2.37zm.41-4.24c-.37 1.49-2.662.735-3.405.55l.654-2.64c.744.18 3.137.524 2.75 2.084v.006z"/>
          </svg>
          <span className="text-orange-400 font-bold text-sm">BTC</span>
        </div>
      </div>

      {/* Satoshi display */}
      {value && parseFloat(value) > 0 && (
        <p className="text-xs text-white/30 mt-2 font-mono">
          ≈ {Number(btcToSats(value)).toLocaleString()} satoshis
        </p>
      )}

      {/* Quick amounts */}
      <div className="flex gap-2 mt-3">
        {quickAmounts.map((pct) => (
          <button
            key={pct}
            onClick={() => applyQuick(pct)}
            disabled={!balanceBTC}
            className="flex-1 py-1 rounded-lg text-xs font-semibold text-white/40 bg-white/5 hover:bg-neon-cyan/10 hover:text-neon-cyan transition-all disabled:opacity-30 disabled:cursor-not-allowed"
          >
            {pct}
          </button>
        ))}
      </div>
    </div>
  )
}

// ─── Tx Status Banner ─────────────────────────────────────────────────────────

function TxBanner({ status, txId, error, onClose }) {
  if (!status) return null

  const cfg = {
    pending: { border: 'border-neon-cyan/30',  bg: 'bg-neon-cyan/10',  text: 'text-neon-cyan',  msg: 'Waiting for OP_Wallet approval…' },
    success: { border: 'border-green-500/30',  bg: 'bg-green-500/10',  text: 'text-green-400',  msg: 'Transaction broadcast successfully!' },
    error:   { border: 'border-red-500/30',    bg: 'bg-red-500/10',    text: 'text-red-400',    msg: error ?? 'Transaction failed' },
  }[status]

  return (
    <div className={`mt-4 rounded-xl border ${cfg.border} ${cfg.bg} px-4 py-3`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className={`text-sm font-bold ${cfg.text}`}>{cfg.msg}</p>
          {status === 'success' && txId && (
            <p className="text-xs text-white/40 font-mono mt-1 break-all">Tx: {txId}</p>
          )}
        </div>
        <button onClick={onClose} className="text-white/30 hover:text-white/60 shrink-0 mt-0.5">
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round"/>
          </svg>
        </button>
      </div>
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function ActionArea({ wallet }) {
  const { isConnected, connect, isConnecting, balance, signAndBroadcast, network: walletNetwork, address, p2trAddress } = wallet
  const { apy } = useContractData()

  const [tab,    setTab]    = useState('deposit')
  const [amount, setAmount] = useState('')

  const [txStatus, setTxStatus] = useState(null)
  const [txId,     setTxId]     = useState(null)
  const [txError,  setTxError]  = useState(null)

  const isDeposit = tab === 'deposit'

  // ── Contract address guard ──────────────────────────────────────────────
  // Check before every render — catches unconfigured .env instantly.
  const contractError = getContractAddressError()

  // ── Network mismatch guard ──────────────────────────────────────────────
  // walletNetwork comes from window.opnet.getNetwork() ('bitcoin' | 'testnet' | 'regtest').
  // BITVAULT_NETWORK is from .env. Warn the user if they don't match.
  const networkMismatch = isConnected && walletNetwork &&
    walletNetwork !== BITVAULT_NETWORK

  // ── Derived balance values ──────────────────────────────────────────────
  const confirmedSats = balance?.confirmed != null ? BigInt(balance.confirmed) : null
  const balanceBTC    = confirmedSats != null ? satsToBTC(confirmedSats) : null

  const maxDepositSats = confirmedSats != null && confirmedSats > MIN_FEE_RESERVE_SATS
    ? confirmedSats - MIN_FEE_RESERVE_SATS
    : 0n
  const maxDepositBTC = satsToBTC(maxDepositSats)

  // ── Live input validation ───────────────────────────────────────────────
  const inputSats = amount && parseFloat(amount) > 0 ? btcToSats(amount) : 0n

  const validationError = useMemo(() => {
    if (!amount || parseFloat(amount) <= 0) return null
    if (isDeposit) {
      return isConnected
        ? validateDepositAmount(inputSats, confirmedSats ?? 0n)
        : null
    }
    return validateWithdrawAmount(inputSats)
  }, [amount, isDeposit, isConnected, inputSats, confirmedSats])

  const tickets = inputSats > 0n ? Number(inputSats / 10_000n) : 0

  const resetTx = () => { setTxStatus(null); setTxId(null); setTxError(null) }

  // ── Transaction handler ─────────────────────────────────────────────────
  const handleAction = async () => {
    if (!isConnected)  { connect(); return }
    if (contractError) return   // blocked at UI level — shouldn't reach here
    if (!amount || parseFloat(amount) <= 0) return
    if (validationError) return

    resetTx()
    setTxStatus('pending')

    try {
      const sats   = btcToSats(amount)
      // buildDepositParams / buildWithdrawParams both:
      //   • Re-validate the P2TR address (throws if wrong)
      //   • Encode calldata correctly: selector + encodeUint256(sats)
      //   • Include feeRate + priorityFee (required by ITransactionParameters)
      //   • Omit 'network' — wallet reads it from wallet.getChainType()
      // The `from` field must be the wallet's native opt1... address as returned
      // by getAccounts(). The extension rejects tb1p... with "invalid prefix".
      const fromAddr = address

      // Fetch the 32-byte contract seed (64-char hex) required by the extension's
      // IInteractionParameters.contract field.  Falls back to the raw opt1 address
      // string if the RPC does not return a usable key.
      const contractSecret = await fetchContractSecret(BITVAULT_CONTRACT_ADDRESS, BITVAULT_NETWORK)

      // The OP_Wallet extension manages UTXOs internally. Passing an empty array
      // satisfies the SDK's non-null guard (.map() on this field) and lets the
      // extension select its own real UTXOs for signing.
      const utxos = []
      console.log('[BitVault] contractSecret:', contractSecret ? 'ok' : 'null')

      const params = isDeposit
        ? buildDepositParams(sats, fromAddr, utxos, contractSecret)
        : buildWithdrawParams(sats, fromAddr, utxos, contractSecret)

      const result = await signAndBroadcast(params)

      // result = [BroadcastedTx, BroadcastedTx, UTXO[], txId]
      const id = Array.isArray(result)
        ? (result[3] ?? result[0]?.txId ?? result[0]?.id)
        : (result?.txId ?? result?.id)

      setTxId(id ?? null)
      setTxStatus('success')
      setAmount('')
    } catch (err) {
      const msg = err?.message ?? 'Transaction rejected or failed'
      setTxError(msg)
      setTxStatus('error')
      console.error('[BitVault] Transaction error:', err)
      if (err?.stack) console.error('[BitVault] Stack:', err.stack)
    }
  }

  // ── Button label ────────────────────────────────────────────────────────
  const btnLabel = () => {
    if (!isConnected)           return 'Connect OP_Wallet to Continue'
    if (contractError)          return 'Contract Not Deployed'
    if (txStatus === 'pending') return 'Waiting for Wallet Approval…'
    if (!amount || parseFloat(amount) <= 0) return 'Enter BTC Amount'
    if (validationError)        return 'Invalid Amount'
    const btcAmt = parseFloat(amount).toFixed(8)
    return isDeposit ? `Deposit ${btcAmt} BTC` : `Withdraw ${btcAmt} BTC`
  }

  const btnDisabled =
    txStatus === 'pending' ||
    isConnecting ||
    !!contractError ||
    (isConnected && !!validationError && !!amount)

  return (
    <section id="protocol" className="relative py-20 px-6">
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
        <div className="w-[500px] h-[500px] rounded-full blur-3xl opacity-10"
          style={{ background: 'radial-gradient(circle, #00F5FF 0%, transparent 70%)' }} />
      </div>

      <div className="max-w-xl mx-auto relative">
        {/* Header */}
        <div className="text-center mb-10">
          <p className="text-neon-cyan text-xs font-bold tracking-widest uppercase mb-3">Bitcoin Layer 1 · OP_NET</p>
          <h2 className="text-4xl font-black text-white">
            Your Bitcoin, <span className="text-shimmer">Your Rules</span>
          </h2>
          <p className="text-white/40 text-sm mt-3">
            Deposit BTC to earn yield &amp; enter prize draws. Withdraw anytime — no lock-ups.
          </p>
        </div>

        {/* Panel */}
        <div className="rounded-2xl glass-card border border-white/10 p-6 border-glow-cyan">

          {/* ── Contract not configured banner ── */}
          {contractError && (
            <div className="mb-5 rounded-xl border border-yellow-400/30 bg-yellow-400/10 px-4 py-3">
              <div className="flex items-start gap-2">
                <svg className="w-4 h-4 text-yellow-400 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
                  <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
                </svg>
                <div>
                  <p className="text-sm font-bold text-yellow-400">Contract Not Deployed</p>
                  <p className="text-xs text-yellow-400/70 mt-1">
                    Add your deployed P2TR address to <code className="bg-black/30 px-1 rounded">.env</code> as{' '}
                    <code className="bg-black/30 px-1 rounded">VITE_BITVAULT_CONTRACT_ADDRESS</code>, then restart the dev server.
                  </p>
                  <p className="text-xs text-yellow-400/50 mt-1 font-mono">
                    Required format: tb1p… (testnet) · bc1p… (mainnet)
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* ── Network mismatch banner ── */}
          {networkMismatch && (
            <div className="mb-5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3">
              <div className="flex items-start gap-2">
                <svg className="w-4 h-4 text-red-400 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01" strokeLinecap="round"/>
                </svg>
                <div>
                  <p className="text-sm font-bold text-red-400">Network Mismatch</p>
                  <p className="text-xs text-red-400/70 mt-1">
                    OP_Wallet is on <span className="font-mono font-bold">{walletNetwork}</span> but{' '}
                    <code className="bg-black/30 px-1 rounded">.env</code> has{' '}
                    <span className="font-mono font-bold">{BITVAULT_NETWORK}</span>.{' '}
                    Update <code className="bg-black/30 px-1 rounded">VITE_NETWORK</code> in your .env file to match.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Tabs */}
          <div className="flex gap-2 mb-6 p-1 rounded-xl bg-dark-800/80">
            <TabButton active={isDeposit}  onClick={() => { setTab('deposit');  setAmount(''); resetTx() }}>↓ Deposit</TabButton>
            <TabButton active={!isDeposit} onClick={() => { setTab('withdraw'); setAmount(''); resetTx() }}>↑ Withdraw</TabButton>
          </div>

          {/* Input */}
          <BTCInput
            value={amount}
            onChange={setAmount}
            balanceBTC={isConnected ? balanceBTC : null}
            maxBTC={isConnected ? maxDepositBTC : null}
          />

          {/* Inline validation error */}
          {validationError && amount && parseFloat(amount) > 0 && (
            <div className="mt-3 flex items-start gap-2 px-3 py-2 rounded-lg border border-red-500/30 bg-red-500/10">
              <svg className="w-4 h-4 text-red-400 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01" strokeLinecap="round"/>
              </svg>
              <p className="text-xs text-red-400">{validationError}</p>
            </div>
          )}

          {/* Info rows */}
          <div className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-white/40">Protocol APY</span>
              <span className="text-neon-cyan font-semibold">{apy != null ? `${apy}%` : '—'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-white/40">Prize Tickets</span>
              <span className="text-neon-purple font-semibold">
                {isDeposit && tickets > 0 ? `+${tickets.toLocaleString()} tickets` : '—'}
              </span>
            </div>

            {/* Fee breakdown — always visible so user knows what to expect */}
            <div className="flex justify-between">
              <span className="text-white/40">Est. Miner Fee</span>
              <span className="text-white/60 font-mono text-xs">
                ~{satsToBTC(MIN_FEE_RESERVE_SATS)} BTC ({DEFAULT_FEE_RATE} sat/vB)
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-white/40">Max Deposit</span>
              <span className="text-white/60 font-mono text-xs">
                {isConnected && maxDepositSats > 0n
                  ? `${maxDepositBTC} BTC`
                  : '—'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-white/40">Withdrawal Fee</span>
              <span className="text-white/60 font-semibold">{isDeposit ? 'None' : '0.1%'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-white/40">Network</span>
              <span className={`font-mono text-xs flex items-center gap-1.5 ${networkMismatch ? 'text-red-400' : 'text-orange-400'}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${networkMismatch ? 'bg-red-400 animate-pulse' : 'bg-orange-400'}`} />
                {isConnected && walletNetwork ? walletNetwork : BITVAULT_NETWORK} · OP_NET
              </span>
            </div>
          </div>

          <div className="my-5 border-t border-white/5" />

          {/* CTA */}
          <button
            onClick={handleAction}
            disabled={btnDisabled}
            className={`w-full py-4 rounded-xl font-bold text-base transition-all duration-200 ${
              btnDisabled ? 'opacity-60 cursor-not-allowed' : 'hover:scale-[1.02] active:scale-100'
            }`}
            style={{
              background: txStatus === 'success'
                ? 'linear-gradient(135deg, #00C853, #00E676)'
                : validationError && amount
                ? 'linear-gradient(135deg, #555, #333)'
                : 'linear-gradient(135deg, #00F5FF, #BF00FF)',
              boxShadow: txStatus === 'success' ? '0 0 40px #00C85333' : '0 0 40px #00F5FF33',
              color: '#050510',
            }}
          >
            <span className="flex items-center justify-center gap-2">
              {(txStatus === 'pending' || isConnecting) && (
                <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
                </svg>
              )}
              {txStatus === 'success' ? '✓ Transaction Broadcast!' : btnLabel()}
            </span>
          </button>

          <TxBanner status={txStatus} txId={txId} error={txError} onClose={resetTx} />

          {!isConnected && (
            <p className="text-center text-xs text-white/30 mt-3">OP_Wallet required · Bitcoin Layer 1</p>
          )}
        </div>

        {/* Badges */}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-white/30">
          {['Audited', 'Non-Custodial', 'Open Source', 'OP_NET L1'].map((b) => (
            <span key={b} className="flex items-center gap-1">
              <svg className="w-3 h-3 text-neon-cyan" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M20 7L9 18l-5-5" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
              {b}
            </span>
          ))}
        </div>
      </div>
    </section>
  )
}
