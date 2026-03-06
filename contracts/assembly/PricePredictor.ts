/**
 * PricePredictor.ts — OP_NET AssemblyScript Smart Contract
 *
 * BTC Price Prediction Pool on Bitcoin L1 via OP_NET.
 * Players bet on the last two digits of the BTC/USD price at midnight UTC.
 * The entire prize pool from all bets on the winning square is split equally
 * among every player who chose that square.
 *
 * ─── SELECTOR INVARIANT ───────────────────────────────────────────────────────
 * encodeSelector(sig) == keccak256(sig)[0:4] (both use 4-byte ABI selector).
 * The write selector MUST match computeSelector() in src/lib/predictor.js.
 *
 *   placeBet(uint256[])  → encodeSelector('placeBet(uint256[])')
 *
 * Read selectors computed at contract side via encodeSelector, matched by
 * keccak256 on the frontend in opnet-rpc.js / predictor.js.
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * Storage layout (Blockchain.nextPointer slots, allocated at module load):
 *   totalPoolPointer       → total sats collected across all squares
 *   totalBetsPointer       → total number of individual square bets placed
 *   squareBetCountPointer  → mapping: squareNum (0–99) → bet count (u256)
 *
 * Bet rules:
 *   - Each square costs exactly SATS_PER_SQUARE (10,000 sat = 0.0001 BTC)
 *   - A player may bet on multiple squares in one call
 *   - Maximum 100 squares per call (one full grid sweep)
 *   - Square numbers must be in range 0–99 inclusive
 */

import { u256 } from '@btc-vision/as-bignum/assembly';
import {
    ADDRESS_BYTE_LENGTH,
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
// Must use string-typed params — AS recognises this as the override for
// ~lib/builtins/abort and removes (import "env" "abort") from the WASM binary.
export function abort(message: string, fileName: string, line: u32, column: u32): void {
    revertOnError(message, fileName, line, column);
}

// ─── Storage pointers (module-level, allocated before any class is constructed) ─

const totalPoolPointer:      u16 = Blockchain.nextPointer;
const totalBetsPointer:      u16 = Blockchain.nextPointer;
const squareBetCountPointer: u16 = Blockchain.nextPointer;

// ─── Constants ────────────────────────────────────────────────────────────────

/** Fixed cost per square: 10,000 satoshis (0.0001 BTC) */
const SATS_PER_SQUARE: u256 = u256.fromU64(10_000);

/** Highest valid square number */
const MAX_SQUARE: u256 = u256.fromU64(99);

/** Max squares the contract accepts in a single placeBet call */
const MAX_SQUARES_PER_CALL: u64 = 100;

// ─── Selectors ────────────────────────────────────────────────────────────────

// WRITE — encodeSelector matches keccak256, aligns with src/lib/predictor.js
const SEL_PLACE_BET:         u32 = encodeSelector('placeBet(uint256[])');

// READ — matched by opnet-rpc.js keccak256 calls on the frontend
const SEL_TOTAL_POOL:        u32 = encodeSelector('getTotalPool()');
const SEL_TOTAL_BETS:        u32 = encodeSelector('getTotalBets()');
const SEL_SQUARE_BET_COUNT:  u32 = encodeSelector('getSquareBetCount(uint256)');

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Convert a u64 value into a 30-byte sub-pointer (big-endian, last 8 bytes).
 * Used as the sub-key for per-square storage lookups.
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
class BetPlacedEvent extends NetEvent {
    constructor(bettor: Address, squaresCount: u256, totalCost: u256) {
        const data = new BytesWriter(ADDRESS_BYTE_LENGTH + U256_BYTE_LENGTH * 2);
        data.writeAddress(bettor);
        data.writeU256(squaresCount);
        data.writeU256(totalCost);
        super('BetPlaced', data);
    }
}

// ─── Contract ─────────────────────────────────────────────────────────────────

@final
export class PricePredictor extends OP_NET {

    // ── Singleton storage ────────────────────────────────────────────────────
    private readonly totalPool: StoredU256 = new StoredU256(totalPoolPointer, EMPTY_POINTER);
    private readonly totalBets: StoredU256 = new StoredU256(totalBetsPointer, EMPTY_POINTER);

    // ── Dispatch ─────────────────────────────────────────────────────────────

    public override execute(method: Selector, calldata: Calldata): BytesWriter {
        switch (method) {
            case SEL_PLACE_BET:        return this._placeBet(calldata);
            case SEL_TOTAL_POOL:       return this._getTotalPool();
            case SEL_TOTAL_BETS:       return this._getTotalBets();
            case SEL_SQUARE_BET_COUNT: return this._getSquareBetCount(calldata);
            default:
                throw new Revert(`PricePredictor: unknown selector 0x${method.toString(16)}`);
        }
    }

    // ── Write functions ───────────────────────────────────────────────────────

    /**
     * placeBet(uint256[] squares)   — selector: encodeSelector('placeBet(uint256[])')
     *
     * Record a bet on one or more squares. The BTC is transferred at the OP_NET
     * protocol level; this function updates on-chain accounting.
     *
     * Calldata layout after the 4-byte selector (ABI-encoded uint256[]):
     *   [32] ABI offset word = 32 (pointer to array start)
     *   [32] array length N
     *   [N×32] square numbers, each a big-endian uint256 in range 0–99
     *
     * Effects:
     *   - squareBetCount[sq]++ for each sq in squares
     *   - totalPool += N × SATS_PER_SQUARE
     *   - totalBets += N
     *   - emits BetPlaced(sender, N, totalCost)
     *
     * Returns: total cost (N × SATS_PER_SQUARE) as u256
     */
    private _placeBet(calldata: Calldata): BytesWriter {
        // Skip ABI offset word (always 32 for a single dynamic arg)
        calldata.readU256();

        const count: u256 = calldata.readU256();
        const n: u64 = count.toU64();

        if (n === 0) throw new Revert('PricePredictor: no squares selected');
        if (n > MAX_SQUARES_PER_CALL) throw new Revert('PricePredictor: max 100 squares per call');

        const sender: Address = Blockchain.tx.sender;

        // Increment bet count for each selected square
        for (let i: u64 = 0; i < n; i++) {
            const sq: u256 = calldata.readU256();
            if (sq > MAX_SQUARE) throw new Revert('PricePredictor: square out of range (0-99)');

            const key = encodePointer(
                squareBetCountPointer,
                u64ToSubPointer(sq.toU64()),
                true,
                'sq-count',
            );
            const raw     = Blockchain.getStorageAt(key);
            const current = u256.fromUint8ArrayBE(raw);
            Blockchain.setStorageAt(key, SafeMath.add(current, u256.One).toUint8Array(true));
        }

        const totalCost: u256 = SafeMath.mul(count, SATS_PER_SQUARE);
        this.totalPool.value = SafeMath.add(this.totalPool.value, totalCost);
        this.totalBets.value = SafeMath.add(this.totalBets.value, count);

        this.emitEvent(new BetPlacedEvent(sender, count, totalCost));

        const out = new BytesWriter(U256_BYTE_LENGTH);
        out.writeU256(totalCost);
        return out;
    }

    // ── Read functions ────────────────────────────────────────────────────────

    /** getTotalPool() → uint256 — sum of all sats wagered on this contract */
    private _getTotalPool(): BytesWriter {
        const out = new BytesWriter(U256_BYTE_LENGTH);
        out.writeU256(this.totalPool.value);
        return out;
    }

    /** getTotalBets() → uint256 — total number of individual square bets ever placed */
    private _getTotalBets(): BytesWriter {
        const out = new BytesWriter(U256_BYTE_LENGTH);
        out.writeU256(this.totalBets.value);
        return out;
    }

    /**
     * getSquareBetCount(uint256 squareNum) → uint256
     *
     * Returns how many bets have been placed on a specific square (0–99).
     */
    private _getSquareBetCount(calldata: Calldata): BytesWriter {
        const sq: u256 = calldata.readU256();
        if (sq > MAX_SQUARE) throw new Revert('PricePredictor: square out of range (0-99)');

        const key = encodePointer(
            squareBetCountPointer,
            u64ToSubPointer(sq.toU64()),
            true,
            'sq-count',
        );
        const raw   = Blockchain.getStorageAt(key);
        const count = u256.fromUint8ArrayBE(raw);

        const out = new BytesWriter(U256_BYTE_LENGTH);
        out.writeU256(count);
        return out;
    }
}

// ─── Contract registration ─────────────────────────────────────────────────────
Blockchain.contract = () => new PricePredictor();

// ─── Runtime entry points ──────────────────────────────────────────────────────
export * from '@btc-vision/btc-runtime/runtime/exports';
