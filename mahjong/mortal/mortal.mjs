// Mortal（強化学習の麻雀AI）を端末内で動かす。
// 4席それぞれに専用の局面を持たせ、その席から見える情報だけを渡す（他家の手牌・山は渡さない）。
// 局面変換: libriichi v4 (AGPL-3.0) の WASM / 重み: Mortal-S42 (Apache-2.0)。重みは同梱せず、利用者が選んだファイルを端末に保存する。
import initEncoder from './encoder.js';

export const MODEL = {
  size: 43673425, sha256: '30381bf21389e2d25d3edf48fed11bf772336ef3daeee67d1bdae7fb9dd30cb4',
  page: 'https://huggingface.co/xzhe121/Mortal-S42-onnx',
  url: 'https://huggingface.co/xzhe121/Mortal-S42-onnx/resolve/main/model.onnx?download=true',
};
const OBS = 1012 * 34, enc = new TextEncoder();
const RED = new Set([16, 52, 88]), redIdx = { 4: 34, 13: 35, 22: 36 };
const discardIdx = id => RED.has(id) ? redIdx[id >> 2] : id >> 2;
export const REACH = 37, KAN = 42, WIN = 43, KYUSHU = 44, PASS = 45;

// エンジンの選択肢 → Mortal の行動番号(0-45) の対応表
export function candidates(g, s, o) {
  const m = new Map(), p = g.P[s];
  if (o.type === 'turn') {
    for (const id of o.discards) { const i = discardIdx(id); if (!m.has(i) || id === p.drawn) m.set(i, { a: 'discard', id }); }
    if (o.riichi.length) m.set(REACH, { a: 'riichi' });
    if (o.ankan.length) m.set(KAN, { a: 'ankan', k: o.ankan[0] }); else if (o.kakan.length) m.set(KAN, { a: 'kakan', id: o.kakan[0] });
    if (o.tsumo) m.set(WIN, { a: 'tsumo' });
    if (o.kyuushu) m.set(KYUSHU, { a: 'kyuushu' });
  } else {
    const k = o.id >> 2;
    for (const t of o.chi) m.set(38 + t.filter(i => i >> 2 < k).length, { a: 'chi', tiles: t });
    if (o.pon) m.set(41, { a: 'pon', tiles: o.pon });
    if (o.minkan) m.set(KAN, { a: 'minkan', tiles: o.minkan });
    if (o.ron) m.set(WIN, { a: 'ron' });
    m.set(PASS, null);
  }
  return m;
}
const bestOf = (q, keys) => [...keys].reduce((b, i) => b < 0 || q[i] > q[b] ? i : b, -1);

export class Table {
  kinds = 2; // whatIf が場・供託・赤の条件に対応している印
  // infer(obs Float32Array, mask Uint8Array) → Promise<46個のQ値>
  constructor(wasm, infer) { this.w = wasm; this.infer = infer; this.st = [0, 0, 0, 0]; this.log = [[], [], [], []]; }
  apply(st, ev) {
    const b = enc.encode(JSON.stringify(ev)), p = this.w.alloc_bytes(b.length);
    new Uint8Array(this.w.memory.buffer, p, b.length).set(b);
    const r = this.w.apply_event(st, p, b.length);
    this.w.free_bytes(p, b.length);
    if (r < 0) throw Error(`Mortal が局面を読めません (${ev.type} ${r})`);
  }
  // seat は mjai の席番号
  feed(ev) {
    for (let a = 0; a < 4; a++) {
      let e = ev;
      if (ev.type === 'start_kyoku') {
        if (this.st[a]) this.w.drop_state(this.st[a]);
        this.st[a] = this.w.new_state(a); this.log[a] = [];
        e = { ...ev, tehais: ev.tehais.map((h, i) => i === a ? h : Array(13).fill('?')) };
      } else if (ev.type === 'tsumo' && ev.actor !== a) e = { ...ev, pai: '?' };
      this.apply(this.st[a], e); this.log[a].push(e);
    }
  }
  encode(st) {
    const o = this.w.alloc_bytes(OBS * 4), m = this.w.alloc_bytes(46);
    try {
      if (this.w.encode_state(st, o, m) !== 0) throw Error('Mortal の局面変換に失敗しました');
      return { obs: new Float32Array(this.w.memory.buffer.slice(o, o + OBS * 4)), mask: new Uint8Array(this.w.memory.buffer.slice(m, m + 46)) };
    } finally { this.w.free_bytes(o, OBS * 4); this.w.free_bytes(m, 46); }
  }
  legal(a) { return [...this.encode(this.st[a]).mask].flatMap((v, i) => v ? [i] : []); }
  // リーチ宣言後の打牌を、局面の写しに「リーチ」を足して尋ねる
  async reachTile(a, log, ids) {
    const st = this.w.new_state(a);
    try {
      for (const e of log) this.apply(st, e);
      this.apply(st, { type: 'reach', actor: a });
      const { obs, mask } = this.encode(st), q = await this.infer(obs, mask), m = new Map();
      for (const id of ids) if (mask[discardIdx(id)] && !(m.has(discardIdx(id)) && id !== ids.drawn)) m.set(discardIdx(id), id);
      return m.get(bestOf(q, m.keys())) ?? ids[0];
    } finally { this.w.drop_state(st); }
  }
  // → {q, best(行動番号), act(エンジンの行動), cands}
  async decide(g, s, o) {
    const a = g.actor(s), m = candidates(g, s, o), { obs, mask } = this.encode(this.st[a]), log = this.log[a].slice();
    const drawn = g.P[s].drawn, keys = [...m.keys()].filter(i => mask[i]);
    if (!keys.length) throw Error('Mortal の合法手と一致しません');
    const obs0 = obs.slice(), q = await this.infer(obs, mask), best = bestOf(q, keys);
    let act = m.get(best);
    if (best === REACH) act = { a: 'discard', riichi: true, id: await this.reachTile(a, log, Object.assign(o.riichi.slice().sort((x, y) => (y === drawn) - (x === drawn)), { drawn })) };
    // Mortal が入力として受け取っている「ひとり麻雀」計算（他家なし・ツモ和了のみ）のテンパイ率・和了率・打点期待値
    const at = (row, k) => obs0[row * 34 + k], sp = {};
    if (o.type === 'turn') for (const i of keys) if (i < 37) { const k = i < 34 ? i : (i - 34) * 9 + 4; if (at(961, k) > 0) sp[i] = [at(961, k), at(978, k), Math.round(at(995, k) * at(890, 0) * 30000)]; }
    return { q: [...q], best, act, keys, sp, log, cands: m };
  }
  // 条件を1つだけ変えた局面を作り直して尋ね、何が判断を動かしたかを調べる（kind が空なら元の局面のまま）
  async whatIf(a, log, keys, kind) {
    const mine = log.find(e => e.type === 'start_kyoku').tehais[a], held = t => mine.includes(t) || log.some(e => e.pai === t || (e.consumed || []).includes(t) || e.dora_marker === t);
    const next = { E: 'S', S: 'W', W: 'N', N: 'E', P: 'F', F: 'C', C: 'P' }, free = Object.keys(next).filter(t => !held(next[t])).concat('ESWNPFC'.split(''));
    let n = 0;
    const ev = log.filter(e => !(kind === 'riichi' && /^reach/.test(e.type) && e.actor !== a)).map(e => {
      if (kind === 'score' && e.type === 'start_kyoku') return { ...e, scores: [25000, 25000, 25000, 25000] };
      if (kind === 'dora' && e.dora_marker) return { ...e, dora_marker: free[n++ % free.length] };
      if (kind === 'wind' && e.type === 'start_kyoku') return { ...e, bakaze: 'E' };
      if (kind === 'pot' && e.type === 'start_kyoku') return { ...e, honba: 0, kyotaku: 0 };
      if (kind === 'red') return JSON.parse(JSON.stringify(e).replace(/"(5[mps])r"/g, '"$1"'));
      return e;
    });
    const st = this.w.new_state(a);
    try {
      for (const e of ev) this.apply(st, e);
      const { obs, mask } = this.encode(st), at = i => kind === 'red' && i > 33 && i < 37 ? (i - 34) * 9 + 4 : i, ks = keys.filter(i => mask[at(i)]); if (ks.length < 2) return null;
      const r = await this.infer(obs, mask), q = [...r].map((x, i) => r[at(i)]); return { q: [...q], keys: ks, best: bestOf(q, ks) };
    } finally { this.w.drop_state(st); }
  }
}

// ---------- モデルの保存と推論ワーカー ----------
// 保存先は麻雀LAB と同じ名前・形式。同じサイトで配信されていれば、読み込み済みのモデルをそのまま使える
const DB = 'mahjong-lab-s42-local-weights';
const openDB = () => new Promise((ok, ng) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onsuccess = () => ok(r.result); r.onerror = () => ng(r.error); });
const tx = async (mode, f) => { const db = await openDB(); try { return await new Promise((ok, ng) => { const t = db.transaction('files', mode), r = f(t.objectStore('files')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => ng(t.error || Error('保存できません')); }); } finally { db.close(); } };
async function verify(buf) {
  if (buf.byteLength !== MODEL.size) throw Error('Mortal-S42 の model.onnx（43.7MB）ではないようです');
  let hex;
  try { hex = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join(''); }
  catch { hex = await (await import('./sha256.mjs')).sha256Fallback(new Uint8Array(buf)); } // Safari は大きな入力で失敗することがある
  if (hex !== MODEL.sha256) throw Error('ファイルの中身が公開されている Mortal-S42 と一致しません');
}
export async function stored() { try { const v = await tx('readonly', s => s.get('s42')); const d = v && (v.version === 2 ? v.data : v); return d ? (d instanceof ArrayBuffer ? d : await d.arrayBuffer()) : null; } catch { return null; } }
export async function download(onProgress) {
  const r = await fetch(MODEL.url); if (!r.ok) throw Error(`配布元から取得できません (HTTP ${r.status})`);
  const out = new Uint8Array(MODEL.size), rd = r.body.getReader(); let n = 0;
  for (; ;) { const { done, value } = await rd.read(); if (done) break; if (n + value.length > MODEL.size) throw Error('想定と違うファイルです'); out.set(value, n); n += value.length; onProgress(n / MODEL.size); }
  if (n !== MODEL.size) throw Error('途中で切れました。もう一度試してください');
  return out.buffer;
}
// buf を検証し（save なら端末に保存して）推論できる状態にする
export async function boot(buf, { save = false } = {}) {
  await verify(buf);
  let saved = true; if (save) { try { await tx('readwrite', s => s.put({ version: 2, data: buf }, 's42')); navigator.storage?.persist?.(); } catch { saved = false; } }
  const wasm = await initEncoder({ module_or_path: new URL('encoder_bg.wasm', import.meta.url) });
  const w = new Worker(new URL('worker.mjs', import.meta.url), { type: 'module' }), wait = new Map(); let n = 0;
  const call = (msg, tr) => new Promise((ok, ng) => { wait.set(++n, [ok, ng]); w.postMessage({ ...msg, id: n }, tr); });
  w.onmessage = ({ data: d }) => { const p = wait.get(d.id); wait.delete(d.id); if (p) d.error ? p[1](Error(d.error)) : p[0](d.q); };
  w.onerror = e => { for (const [, ng] of wait.values()) ng(Error(e.message || '推論を始められません')); wait.clear(); };
  await call({ model: buf }, [buf]);
  const infer = (obs, mask) => call({ obs, mask }, [obs.buffer, mask.buffer]);
  return { saved, infer, table: () => new Table(wasm, infer) };
}
