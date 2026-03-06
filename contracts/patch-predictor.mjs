/**
 * patch-predictor.mjs — WASM binary patcher for PricePredictor.wasm
 *
 * Identical logic to patch-wasm.mjs but targets build/PricePredictor.wasm.
 *
 * Eliminates (import "env" "abort") by:
 *   1. Removing the env.abort entry from the import section
 *   2. Prepending a local abort_trap function (body: unreachable + end)
 *   3. Remapping all call indices in the code section
 *
 * Import order is the same as BitVault — btc-runtime always injects the same
 * 8 host imports (abort[0], sha256[1], exit[2], environment[3], calldata[4],
 * load[5], store[6], emit[7]). After removing abort[0] and inserting the
 * abort_trap local at position 7, the CALL_MAP below corrects every call site.
 */

import { readFileSync, writeFileSync } from 'fs'
import { dirname, resolve } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const wasmFile  = resolve(__dirname, 'build/PricePredictor.wasm')

// ── LEB128 helpers ───────────────────────────────────────────────────────────

function readU(buf, offset) {
  let result = 0, shift = 0, start = offset
  while (true) {
    const b = buf[offset++]
    result |= (b & 0x7f) << shift
    if (!(b & 0x80)) break
    shift += 7
  }
  return [result, offset - start]
}

function writeU(value) {
  const out = []
  do {
    let byte = value & 0x7f
    value >>>= 7
    if (value !== 0) byte |= 0x80
    out.push(byte)
  } while (value !== 0)
  return Buffer.from(out)
}

// ── Parse binary into sections ───────────────────────────────────────────────

const raw = readFileSync(wasmFile)
const magic = raw.readUInt32LE(0)
if (magic !== 0x6d736100) throw new Error('Not a WASM file')

const sections = []
let p = 8
while (p < raw.length) {
  const id = raw[p]
  const [len, lbytes] = readU(raw, p + 1)
  const payloadStart = p + 1 + lbytes
  sections.push({ id, payload: raw.slice(payloadStart, payloadStart + len) })
  p = payloadStart + len
}

// ── Find type index for (i32 i32 i32 i32) -> () ──────────────────────────────

let abortTypeIdx = -1
for (const sec of sections) {
  if (sec.id !== 0x01) continue
  let [count, bytes] = readU(sec.payload, 0); let q = bytes
  for (let i = 0; i < count; i++) {
    if (sec.payload[q++] !== 0x60) throw new Error('Expected func type')
    const [pcnt, pb] = readU(sec.payload, q); q += pb
    const params = []; for (let j = 0; j < pcnt; j++) params.push(sec.payload[q++])
    const [rcnt, rb] = readU(sec.payload, q); q += rb
    for (let j = 0; j < rcnt; j++) q++
    if (pcnt === 4 && params.every(t => t === 0x7f) && rcnt === 0) {
      abortTypeIdx = i; break
    }
  }
  break
}
if (abortTypeIdx < 0) throw new Error('Could not find (i32,i32,i32,i32)->() type')

// ── Check if env.abort import exists ─────────────────────────────────────────

let hasAbort = false
for (const sec of sections) {
  if (sec.id !== 0x02) continue
  let [count, bytes] = readU(sec.payload, 0); let q = bytes
  for (let i = 0; i < count; i++) {
    const [ml, mb] = readU(sec.payload, q); q += mb
    const mod = sec.payload.slice(q, q + ml).toString('utf8'); q += ml
    const [nl, nb] = readU(sec.payload, q); q += nb
    const name = sec.payload.slice(q, q + nl).toString('utf8'); q += nl
    q++
    const [, tb] = readU(sec.payload, q); q += tb
    if (mod === 'env' && name === 'abort') { hasAbort = true; break }
  }
  break
}

if (!hasAbort) {
  console.log('[patch-predictor] env.abort import not found — nothing to patch')
  process.exit(0)
}

// ── Rebuild sections ──────────────────────────────────────────────────────────

function buildSection(id, payload) {
  return Buffer.concat([Buffer.from([id]), writeU(payload.length), payload])
}

// Same remapping as patch-wasm.mjs — btc-runtime import order is identical
const CALL_MAP = { 0: 7, 1: 0, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6 }

const rebuilt = sections.map(({ id, payload }) => {
  // ── IMPORT section: remove env.abort ──────────────────────────────────────
  if (id === 0x02) {
    let [count, bytes] = readU(payload, 0); let q = bytes
    const entries = []
    for (let i = 0; i < count; i++) {
      const start = q
      const [ml, mb] = readU(payload, q); q += mb + ml
      const [nl, nb] = readU(payload, q); q += nb
      const name = payload.slice(q, q + nl).toString('utf8'); q += nl
      const kind = payload[q++]
      const [, tb] = readU(payload, q); q += tb
      const pq = start + mb; const mod = payload.slice(pq, pq + ml).toString('utf8')
      if (mod === 'env' && name === 'abort') continue
      entries.push(payload.slice(start, q))
    }
    const newPayload = Buffer.concat([writeU(entries.length), ...entries])
    return buildSection(id, newPayload)
  }

  // ── FUNCTION section: prepend abort_trap type ──────────────────────────────
  if (id === 0x03) {
    const [count, bytes] = readU(payload, 0)
    const newPayload = Buffer.concat([
      writeU(count + 1), writeU(abortTypeIdx), payload.slice(bytes)
    ])
    return buildSection(id, newPayload)
  }

  // ── CODE section: prepend abort_trap body + remap call indices ─────────────
  if (id === 0x0a) {
    const [count, bytes] = readU(payload, 0)
    const abortBody = Buffer.from([0x03, 0x00, 0x00, 0x0b])
    const rest = remapCalls(payload.slice(bytes))
    const newPayload = Buffer.concat([writeU(count + 1), abortBody, rest])
    return buildSection(id, newPayload)
  }

  return buildSection(id, payload)
})

function remapCalls(bodiesPayload) {
  const out = Buffer.from(bodiesPayload)
  let pos = 0
  while (pos < out.length) {
    const [bodySize, bs] = readU(out, pos); pos += bs
    const bodyEnd = pos + bodySize
    const [localCount, lc] = readU(out, pos); pos += lc
    for (let l = 0; l < localCount; l++) {
      const [, pc] = readU(out, pos); pos += pc
      pos++
    }
    while (pos < bodyEnd) {
      const op = out[pos++]
      if (op === 0x10) {
        const [idx, ib] = readU(out, pos)
        if (idx in CALL_MAP) out[pos] = CALL_MAP[idx]
        pos += ib
      }
      else if (op === 0x02 || op === 0x03 || op === 0x04) {
        if (out[pos] === 0x40 || out[pos] >= 0x7b) { pos++ }
        else { while (out[pos] & 0x80) pos++; pos++ }
      }
      else if (op === 0x0c || op === 0x0d) { const [, n] = readU(out, pos); pos += n }
      else if (op === 0x0e) {
        const [n, nb] = readU(out, pos); pos += nb
        for (let i = 0; i <= n; i++) { const [, lb] = readU(out, pos); pos += lb }
      }
      else if (op === 0x11) {
        const [, a] = readU(out, pos); pos += a
        const [, b] = readU(out, pos); pos += b
      }
      else if (op === 0x1c) { const [cnt, cb] = readU(out, pos); pos += cb + cnt }
      else if ((op >= 0x20 && op <= 0x24) || op === 0xd2) { const [, n] = readU(out, pos); pos += n }
      else if (op >= 0x28 && op <= 0x3e) {
        const [, a] = readU(out, pos); pos += a
        const [, b] = readU(out, pos); pos += b
      }
      else if (op === 0x3f || op === 0x40) { pos++ }
      else if (op === 0x41) { while (out[pos] & 0x80) pos++; pos++ }
      else if (op === 0x42) { while (out[pos] & 0x80) pos++; pos++ }
      else if (op === 0x43) { pos += 4 }
      else if (op === 0x44) { pos += 8 }
      else if (op === 0xd0) { pos++ }
      else if (op === 0xfc) {
        const [subop, sn] = readU(out, pos); pos += sn
        if (subop === 8 || subop === 10 || subop === 12 || subop === 14) {
          const [, a] = readU(out, pos); pos += a
          const [, b] = readU(out, pos); pos += b
        } else if (subop === 9 || subop === 11 || subop === 13 || (subop >= 15 && subop <= 17)) {
          const [, a] = readU(out, pos); pos += a
        }
      }
      else if (op === 0xfd) { const [, sn] = readU(out, pos); pos += sn }
      else if (op === 0xfe) { const [, sn] = readU(out, pos); pos += sn }
    }
    pos = bodyEnd
  }
  return out
}

// ── Write patched binary ──────────────────────────────────────────────────────

const header = raw.slice(0, 8)
const newBinary = Buffer.concat([header, ...rebuilt])
writeFileSync(wasmFile, newBinary)
console.log('[patch-predictor] WASM binary patched: env.abort import → local trap function')

// ── Verify ────────────────────────────────────────────────────────────────────

const verify = readFileSync(wasmFile)
const secs2 = []
let p2 = 8
while (p2 < verify.length) {
  const id = verify[p2]
  const [len, lb] = readU(verify, p2 + 1)
  const ps = p2 + 1 + lb
  secs2.push({ id, payload: verify.slice(ps, ps + len) })
  p2 = ps + len
}
for (const sec of secs2) {
  if (sec.id !== 0x02) continue
  let [count, bytes] = readU(sec.payload, 0); let q = bytes
  for (let i = 0; i < count; i++) {
    const [ml, mb] = readU(sec.payload, q); q += mb
    const mod = sec.payload.slice(q, q + ml).toString('utf8'); q += ml
    const [nl, nb] = readU(sec.payload, q); q += nb
    const name = sec.payload.slice(q, q + nl).toString('utf8'); q += nl
    q++
    const [, tb] = readU(sec.payload, q); q += tb
    if (mod === 'env' && name === 'abort') {
      console.error('[patch-predictor] VERIFICATION FAILED: env.abort still present!')
      process.exit(1)
    }
  }
  break
}
console.log('[patch-predictor] Verification: env.abort is gone ✓')
