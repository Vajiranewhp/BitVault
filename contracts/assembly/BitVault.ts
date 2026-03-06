/**
 * BitVault.ts — OP_NET AssemblyScript Smart Contract
 *
 * Prize savings protocol on Bitcoin L1 via OP_NET.
 * Users deposit BTC (in satoshis), earn yield, and participate in prize draws.
 *
 * ─── SELECTOR INVARIANT ───────────────────────────────────────────────────────
 * The write selectors are hardcoded in src/lib/bitvault.js and MUST NOT change.
 * They are the first 4 bytes of keccak256 (sha256 in OP_NET) of the signature.
 *
 *   deposit(uint256)  → 0xb6b55f25
 *   withdraw(uint256) → 0x2e1a7d4d
 *
 * Read selectors are computed by encodeSelector(sig) here and by the frontend's
 * keccak256(sig) in opnet-rpc.js — both hash the same string, so they agree.
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * Storage layout (Blockchain.nextPointer slots, allocated at module load):
 *   tvlPointer          → total value locked (sats)
 *   prizePoolPointer    → accumulated withdrawal fees (sats)
 *   totalWinnersPointer → all-time prize winner count
 *   activeSaversPointer → users with non-zero balance
 *   apyPointer          → current APY in bps (default 720 = 7.20%)
 *   balancesPointer     → AddressMemoryMap: sender → balance (sats)
 *   winnersAddrPointer  → indexed map: winner index → 32-byte address
 *   winnersAmtPointer   → indexed map: winner index → prize amount (sats)
 *
 * Withdrawal fee: 0.10% (10 bps). Fee goes to prize pool.
 */

import { u256 } from '@btc-vision/as-bignum/assembly';
import {
    ADDRESS_BYTE_LENGTH,
    AddressMemoryMap,
    Blockchain,
    BytesWriter,
    Calldata,
    EMPTY_POINTER,
    encodePointer,
    encodeSelector,
    NetEvent,
    OP_NET,
    Revert,
    SafeMath,
    Selector,
    StoredU256,
    U256_BYTE_LENGTH,
} from '@btc-vision/btc-runtime/runtime';
import { Address } from '@btc-vision/btc-runtime/runtime';
import { revertOnError } from '@btc-vision/btc-runtime/runtime/abort/abort';

// ─── abort ────────────────────────────────────────────────────────────────────
// Must use string-typed params (not usize) — that is how AssemblyScript
// recognises this as the override for ~lib/builtins/abort and eliminates the
// (import "env" "abort") from the WASM binary.
// revertOnError calls env_exit which OP_NET DOES provide.
export function abort(message: string, fileName: string, line: u32, column: u32): void {
    revertOnError(message, fileName, line, column);
}

// ─── Storage pointers (module-level, allocated before any class is constructed) ─

const tvlPointer:           u16 = Blockchain.nextPointer;
const prizePoolPointer:     u16 = Blockchain.nextPointer;
const totalWinnersPointer:  u16 = Blockchain.nextPointer;
const activeSaversPointer:  u16 = Blockchain.nextPointer;
const apyPointer:           u16 = Blockchain.nextPointer;
const balancesPointer:      u16 = Blockchain.nextPointer;
const winnersAddrPointer:   u16 = Blockchain.nextPointer;
const winnersAmtPointer:    u16 = Blockchain.nextPointer;

// ─── Constants ────────────────────────────────────────────────────────────────

/** 720 bps = 7.20% default APY */
const DEFAULT_APY_BPS: u256 = u256.fromU64(720);

/** Fee numerator: 10 bps (out of 10,000) = 0.10% */
const WITHDRAWAL_FEE_BPS: u256 = u256.fromU64(10);
const FEE_DENOMINATOR:    u256 = u256.fromU64(10_000);

/** Hard cap on winners returned per call */
const MAX_WINNERS_PER_CALL: u64 = 50;

// ─── Selectors ────────────────────────────────────────────────────────────────

// WRITE — hardcoded to match src/lib/bitvault.js. NEVER rename these functions.
const SEL_DEPOSIT:  u32 = 0xb6b55f25; // keccak256("deposit(uint256)")[0:4]
const SEL_WITHDRAW: u32 = 0x2e1a7d4d; // keccak256("withdraw(uint256)")[0:4]

// READ — computed by encodeSelector (sha256-based), matches opnet-rpc.js keccak256
const SEL_TVL:            u32 = encodeSelector('totalValueLocked()');
const SEL_PRIZE_POOL:     u32 = encodeSelector('prizePool()');
const SEL_TOTAL_WINNERS:  u32 = encodeSelector('totalWinners()');
const SEL_ACTIVE_SAVERS:  u32 = encodeSelector('activeSavers()');
const SEL_CURRENT_APY:    u32 = encodeSelector('currentAPY()');
const SEL_RECENT_WINNERS: u32 = encodeSelector('getRecentWinners(uint256)');

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Convert a u64 index to a 30-byte sub-pointer for use with encodePointer.
 * The index is written big-endian into the last 8 bytes (indices 22-29).
 */
function u64ToSubPointer(idx: u64): Uint8Array {
    const buf = new Uint8Array(30);
    let v = idx;
    for (let i: i32 = 29; i >= 22; i--) {
        buf[i] = <u8>(v & 0xff);
        v >>= 8;
    }
    return buf;
}

// ─── Events ───────────────────────────────────────────────────────────────────

@final
class DepositEvent extends NetEvent {
    constructor(depositor: Address, amount: u256) {
        const data = new BytesWriter(ADDRESS_BYTE_LENGTH + U256_BYTE_LENGTH);
        data.writeAddress(depositor);
        data.writeU256(amount);
        super('Deposit', data);
    }
}

@final
class WithdrawalEvent extends NetEvent {
    constructor(withdrawer: Address, netAmount: u256, fee: u256) {
        const data = new BytesWriter(ADDRESS_BYTE_LENGTH + U256_BYTE_LENGTH * 2);
        data.writeAddress(withdrawer);
        data.writeU256(netAmount);
        data.writeU256(fee);
        super('Withdrawal', data);
    }
}

// ─── Contract ─────────────────────────────────────────────────────────────────

@final
export class BitVault extends OP_NET {

    // ── Singleton storage ────────────────────────────────────────────────────
    private readonly tvl:          StoredU256 = new StoredU256(tvlPointer,          EMPTY_POINTER);
    private readonly prizePool:    StoredU256 = new StoredU256(prizePoolPointer,    EMPTY_POINTER);
    private readonly totalWinners: StoredU256 = new StoredU256(totalWinnersPointer, EMPTY_POINTER);
    private readonly activeSavers: StoredU256 = new StoredU256(activeSaversPointer, EMPTY_POINTER);
    private readonly apy:          StoredU256 = new StoredU256(apyPointer,          EMPTY_POINTER);

    // ── Mapping storage ──────────────────────────────────────────────────────
    private readonly balances: AddressMemoryMap = new AddressMemoryMap(balancesPointer);

    // ── One-time deployment initialisation ───────────────────────────────────

    /**
     * Called once when the contract is first deployed (onDeploy WASM export).
     * Writes the default APY to storage so the value is on-chain from block 1,
     * rather than falling back to the in-memory constant at read time.
     *
     * Vibecode Bible: "onDeployment() handles one-time initialisation tasks."
     */
    public override onDeployment(_calldata: Calldata): void {
        this.apy.value = DEFAULT_APY_BPS;
    }

    // ── Dispatch ─────────────────────────────────────────────────────────────

    /**
     * Main entry point. The OP_NET runtime strips the 4-byte selector from calldata
     * and passes the remaining bytes as `calldata` (a positioned BytesReader).
     */
    public override execute(method: Selector, calldata: Calldata): BytesWriter {
        switch (method) {
            case SEL_DEPOSIT:        return this._deposit(calldata);
            case SEL_WITHDRAW:       return this._withdraw(calldata);
            case SEL_TVL:            return this._totalValueLocked();
            case SEL_PRIZE_POOL:     return this._prizePool();
            case SEL_TOTAL_WINNERS:  return this._totalWinners();
            case SEL_ACTIVE_SAVERS:  return this._activeSavers();
            case SEL_CURRENT_APY:    return this._currentAPY();
            case SEL_RECENT_WINNERS: return this._getRecentWinners(calldata);
            default:
                throw new Revert(`BitVault: unknown selector 0x${method.toString(16)}`);
        }
    }

    // ── Write functions ───────────────────────────────────────────────────────

    /**
     * deposit(uint256 amount)   selector: 0xb6b55f25
     *
     * Record a BTC deposit from the caller. OP_NET transfers the satoshis at the
     * protocol level; this function updates internal accounting.
     *
     * Effects:
     *   - balances[sender] += amount
     *   - tvl += amount
     *   - activeSavers++ (on first deposit)
     *   - emits Deposit(sender, amount)
     *
     * Returns: the deposited amount as u256
     */
    private _deposit(calldata: Calldata): BytesWriter {
        const amount: u256 = calldata.readU256();
        if (amount.isZero()) throw new Revert('BitVault: deposit amount must be > 0');

        const sender: Address = Blockchain.tx.sender;

        const prevBalance: u256 = this.balances.get(sender);
        this.balances.set(sender, SafeMath.add(prevBalance, amount));

        this.tvl.value = SafeMath.add(this.tvl.value, amount);

        if (prevBalance.isZero()) {
            this.activeSavers.value = SafeMath.add(this.activeSavers.value, u256.One);
        }

        this.emitEvent(new DepositEvent(sender, amount));

        const out = new BytesWriter(U256_BYTE_LENGTH);
        out.writeU256(amount);
        return out;
    }

    /**
     * withdraw(uint256 amount)   selector: 0x2e1a7d4d
     *
     * Withdraw satoshis from the caller's balance. Deducts a 0.10% fee.
     *
     * Effects:
     *   - validates balance >= amount
     *   - fee = amount * 10 / 10_000
     *   - balances[sender] -= amount
     *   - tvl -= amount  (net + fee both leave the vault)
     *   - prizePool += fee
     *   - activeSavers-- (if balance hits zero)
     *   - emits Withdrawal(sender, netAmount, fee)
     *
     * Returns: net payout (amount - fee) as u256
     */
    private _withdraw(calldata: Calldata): BytesWriter {
        const amount: u256 = calldata.readU256();
        if (amount.isZero()) throw new Revert('BitVault: withdraw amount must be > 0');

        const sender: Address = Blockchain.tx.sender;

        const balance: u256 = this.balances.get(sender);
        if (balance < amount) throw new Revert('BitVault: insufficient balance');

        // fee = (amount * 10) / 10_000  →  0.10%
        const fee: u256 = SafeMath.div(SafeMath.mul(amount, WITHDRAWAL_FEE_BPS), FEE_DENOMINATOR);
        const net: u256 = SafeMath.sub(amount, fee);

        const newBalance: u256 = SafeMath.sub(balance, amount);
        this.balances.set(sender, newBalance);

        this.tvl.value = SafeMath.sub(this.tvl.value, amount);
        this.prizePool.value = SafeMath.add(this.prizePool.value, fee);

        if (newBalance.isZero()) {
            const savers: u256 = this.activeSavers.value;
            if (!savers.isZero()) {
                this.activeSavers.value = SafeMath.sub(savers, u256.One);
            }
        }

        this.emitEvent(new WithdrawalEvent(sender, net, fee));

        const out = new BytesWriter(U256_BYTE_LENGTH);
        out.writeU256(net);
        return out;
    }

    // ── Read functions ────────────────────────────────────────────────────────

    /** totalValueLocked() → uint256 — sum of all deposits currently held */
    private _totalValueLocked(): BytesWriter {
        const out = new BytesWriter(U256_BYTE_LENGTH);
        out.writeU256(this.tvl.value);
        return out;
    }

    /** prizePool() → uint256 — accumulated withdrawal fees (sats) */
    private _prizePool(): BytesWriter {
        const out = new BytesWriter(U256_BYTE_LENGTH);
        out.writeU256(this.prizePool.value);
        return out;
    }

    /** totalWinners() → uint256 — all-time count of prize winners */
    private _totalWinners(): BytesWriter {
        const out = new BytesWriter(U256_BYTE_LENGTH);
        out.writeU256(this.totalWinners.value);
        return out;
    }

    /** activeSavers() → uint256 — addresses with a non-zero balance */
    private _activeSavers(): BytesWriter {
        const out = new BytesWriter(U256_BYTE_LENGTH);
        out.writeU256(this.activeSavers.value);
        return out;
    }

    /** currentAPY() → uint256 — APY in basis points (720 = 7.20%). Written by onDeployment. */
    private _currentAPY(): BytesWriter {
        const out = new BytesWriter(U256_BYTE_LENGTH);
        out.writeU256(this.apy.value);
        return out;
    }

    /**
     * getRecentWinners(uint256 count) → (address, uint256)[]
     *
     * Returns up to `count` most recent winners, capped at MAX_WINNERS_PER_CALL.
     * ABI-encoded as a dynamic array:
     *
     *   bytes  0-31  : offset = 32
     *   bytes 32-63  : array length n
     *   bytes 64+    : n × (32-byte address + 32-byte amount)
     *
     * Winners are stored by index; we return the n most recent (highest indices).
     */
    private _getRecentWinners(calldata: Calldata): BytesWriter {
        const requested: u256 = calldata.readU256();
        const total: u256 = this.totalWinners.value;

        // cap = min(requested, total, MAX_WINNERS_PER_CALL)
        let n: u256 = requested;
        if (n > total) n = total;
        const maxCap: u256 = u256.fromU64(MAX_WINNERS_PER_CALL);
        if (n > maxCap) n = maxCap;

        const nU64: u64 = n.toU64();
        const totalU64: u64 = total.toU64();

        // Output: 32 (ABI offset) + 32 (length) + n * 64 (address + amount)
        const out = new BytesWriter(32 + 32 + i32(nU64) * (ADDRESS_BYTE_LENGTH + U256_BYTE_LENGTH));
        out.writeU256(u256.fromU64(32));  // ABI offset to array data
        out.writeU256(n);                  // array length

        for (let i: u64 = 0; i < nU64; i++) {
            const idx: u64 = totalU64 - 1 - i; // most recent first

            const addrKey = encodePointer(winnersAddrPointer, u64ToSubPointer(idx), true, 'winners-addr');
            const amtKey  = encodePointer(winnersAmtPointer,  u64ToSubPointer(idx), true, 'winners-amt');

            const addrBytes: Uint8Array = Blockchain.getStorageAt(addrKey);
            const amtBytes:  Uint8Array = Blockchain.getStorageAt(amtKey);

            out.writeBytes(addrBytes);
            out.writeU256(u256.fromUint8ArrayBE(amtBytes));
        }

        return out;
    }

    // ── Internal: record a prize winner ──────────────────────────────────────

    /**
     * _recordWinner(winner, amount)
     *
     * Stores a winner entry and increments totalWinners. Called by future
     * prize-distribution logic (randomness oracle, scheduled draw, etc.).
     *
     * Storage:
     *   winnersAddrPointer[idx]  ← 32-byte address bytes
     *   winnersAmtPointer[idx]   ← amount as big-endian u256 bytes
     */
    protected _recordWinner(winner: Address, amount: u256): void {
        const idx: u64 = this.totalWinners.value.toU64();

        const addrKey = encodePointer(winnersAddrPointer, u64ToSubPointer(idx), true, 'winners-addr');
        const amtKey  = encodePointer(winnersAmtPointer,  u64ToSubPointer(idx), true, 'winners-amt');

        // Address extends Uint8Array (32 bytes) — copy into a fresh buffer for storage
        const addrBytes = new Uint8Array(ADDRESS_BYTE_LENGTH);
        memory.copy(addrBytes.dataStart, winner.dataStart, ADDRESS_BYTE_LENGTH);
        Blockchain.setStorageAt(addrKey, addrBytes);

        Blockchain.setStorageAt(amtKey, amount.toUint8Array(true));

        this.totalWinners.value = SafeMath.add(this.totalWinners.value, u256.One);
    }
}

// ─── Contract registration ─────────────────────────────────────────────────────
// Required: register the contract instance so the OP_NET runtime can call execute().
Blockchain.contract = () => new BitVault();

// ─── Runtime entry points ──────────────────────────────────────────────────────
// Exports execute(calldataLength) and onDeploy(calldataLength) WASM functions
// that OP_NET calls when the contract is invoked or deployed.
export * from '@btc-vision/btc-runtime/runtime/exports';
