/**
 * patch-wasm.mjs — Pure Node.js WASM binary patcher
 *
 * Eliminates the (import "env" "abort") from build/BitVault.wasm by:
 *   1. Removing the env.abort entry from the import section
 *   2. Adding a new local function (abort_trap) as the first local
 *   3. Adding the function body (just unreachable + end) to the code section
 *   4. Remapping all call indices in the code section
 *
 * Index remapping (abort was import 0 out of 8, new local is first at index 7):
 *   old 0 → new 7   (abort → abort_trap local)
 *   old 1 → new 0   (sha256)
 *   old 2 → new 1   (exit)
 *   old 3 → new 2   (environment)
 *   old 4 → new 3   (calldata)
 *   old 5 → new 4   (load)
 *   old 6 → new 5   (store)
 *   old 7 → new 6   (emit)
 *   old 8+ → same   (local functions unchanged)
 */

import { readFileSync, writeFileSync } from 'fs'
import { dirname, resolve } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const wasmFile  = resolve(__dirname, 'build/BitVault.wasm')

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
const version = raw.readUInt32LE(4)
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

// ── Find the type index for (i32 i32 i32 i32) -> () ─────────────────────────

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
    q++ // kind byte
    const [, tb] = readU(sec.payload, q); q += tb // type index
    if (mod === 'env' && name === 'abort') { hasAbort = true; break }
  }
  break
}

if (!hasAbort) {
  console.log('[patch-wasm] env.abort import not found — nothing to patch')
  process.exit(0)
}

// ── Rebuild sections ──────────────────────────────────────────────────────────

function buildSection(id, payload) {
  return Buffer.concat([Buffer.from([id]), writeU(payload.length), payload])
}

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
      // peek back at mod
      const pq = start + mb; const mod = payload.slice(pq, pq + ml).toString('utf8')
      if (mod === 'env' && name === 'abort') continue // remove abort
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
    // abort_trap body: 1 local_count(0), unreachable(0x00), end(0x0b) = 3 bytes → LEB(3)
    const abortBody = Buffer.from([0x03, 0x00, 0x00, 0x0b])
    const rest = remapCalls(payload.slice(bytes))
    const newPayload = Buffer.concat([writeU(count + 1), abortBody, rest])
    return buildSection(id, newPayload)
  }

  return buildSection(id, payload)
})

function remapCalls(bodiesPayload) {
  // Parse each function body; only remap call instruction indices.
  // Format per body: [bodySize LEB128] [localCount LEB128] [local groups…] [instructions…] [0x0b end]
  const out = Buffer.from(bodiesPayload)
  let pos = 0

  while (pos < out.length) {
    const [bodySize, bs] = readU(out, pos); pos += bs
    const bodyEnd = pos + bodySize

    // Skip local declaration groups: each is LEB128(count) + 1 valtype byte
    const [localCount, lc] = readU(out, pos); pos += lc
    for (let l = 0; l < localCount; l++) {
      const [, pc] = readU(out, pos); pos += pc  // count of locals in this group
      pos++  // valtype byte
    }

    // Scan instruction stream up to bodyEnd
    while (pos < bodyEnd) {
      const op = out[pos++]

      if (op === 0x10) {  // call — remap function index
        const [idx, ib] = readU(out, pos)
        if (idx in CALL_MAP) out[pos] = CALL_MAP[idx]
        pos += ib
      }
      else if (op === 0x02 || op === 0x03 || op === 0x04) {
        // block / loop / if — blocktype: 0x40=empty, 0x7b–0x7f=valtype (1 byte); else signed LEB128
        if (out[pos] === 0x40 || out[pos] >= 0x7b) { pos++ }
        else { while (out[pos] & 0x80) pos++; pos++ }
      }
      else if (op === 0x0c || op === 0x0d) { const [, n] = readU(out, pos); pos += n }  // br / br_if
      else if (op === 0x0e) {  // br_table: n+1 label indices
        const [n, nb] = readU(out, pos); pos += nb
        for (let i = 0; i <= n; i++) { const [, lb] = readU(out, pos); pos += lb }
      }
      else if (op === 0x11) {  // call_indirect: type idx + table idx
        const [, a] = readU(out, pos); pos += a
        const [, b] = readU(out, pos); pos += b
      }
      else if (op === 0x1c) {  // select t*: count LEB128 + count valtype bytes
        const [cnt, cb] = readU(out, pos); pos += cb + cnt
      }
      else if ((op >= 0x20 && op <= 0x24) || op === 0xd2) {
        // local.get/set/tee, global.get/set, ref.func — 1 LEB128
        const [, n] = readU(out, pos); pos += n
      }
      else if (op >= 0x28 && op <= 0x3e) {
        // memory load/store — align LEB128 + offset LEB128
        const [, a] = readU(out, pos); pos += a
        const [, b] = readU(out, pos); pos += b
      }
      else if (op === 0x3f || op === 0x40) { pos++ }  // memory.size / memory.grow: reserved byte
      else if (op === 0x41) { while (out[pos] & 0x80) pos++; pos++ }  // i32.const: signed LEB128
      else if (op === 0x42) { while (out[pos] & 0x80) pos++; pos++ }  // i64.const: signed LEB128
      else if (op === 0x43) { pos += 4 }  // f32.const
      else if (op === 0x44) { pos += 8 }  // f64.const
      else if (op === 0xd0) { pos++ }     // ref.null: heaptype byte
      else if (op === 0xfc) {  // misc prefix (trunc_sat / memory+table bulk ops)
        const [subop, sn] = readU(out, pos); pos += sn
        // Two-index ops: memory.init(8), memory.copy(10), table.init(12), table.copy(14)
        if (subop === 8 || subop === 10 || subop === 12 || subop === 14) {
          const [, a] = readU(out, pos); pos += a
          const [, b] = readU(out, pos); pos += b
        }
        // One-index ops: data.drop(9), memory.fill(11), elem.drop(13), table.grow/size/fill(15-17)
        else if (subop === 9 || subop === 11 || subop === 13 || (subop >= 15 && subop <= 17)) {
          const [, a] = readU(out, pos); pos += a
        }
        // subop 0–7 (i*/f* trunc_sat*): no extra immediates
      }
      else if (op === 0xfd) {  // SIMD prefix — not used in this contract
        const [, sn] = readU(out, pos); pos += sn
      }
      else if (op === 0xfe) {  // atomics prefix — not used in this contract
        const [, sn] = readU(out, pos); pos += sn
      }
      // All other opcodes: 0 immediates (0x00–0x01, 0x05–0x0b, 0x0f, 0x1a–0x1b, 0x45–0xc4, …)
    }

    pos = bodyEnd  // safety: advance to next body even if scanner drifted
  }
  return out
}

// ── Write patched binary ──────────────────────────────────────────────────────

const header = raw.slice(0, 8)
const newBinary = Buffer.concat([header, ...rebuilt])
writeFileSync(wasmFile, newBinary)
console.log('[patch-wasm] WASM binary patched: env.abort import → local trap function')

// ── Verify: check that env.abort is gone ──────────────────────────────────────
const verify = readFileSync(wasmFile)
const hasAbortAfter = verify.indexOf(Buffer.from('env')) !== -1 &&
  verify.toString('binary').includes('abort')
// Simple string check - not perfect but catches obvious issues
const sections2 = []
let p2 = 8
while (p2 < verify.length) {
  const id = verify[p2]
  const [len, lb] = readU(verify, p2 + 1)
  const ps = p2 + 1 + lb
  sections2.push({ id, payload: verify.slice(ps, ps + len) })
  p2 = ps + len
}
for (const sec of sections2) {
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
      console.error('[patch-wasm] VERIFICATION FAILED: env.abort still present!')
      process.exit(1)
    }
  }
  break
}
console.log('[patch-wasm] Verification: env.abort is gone from import section ✓')
