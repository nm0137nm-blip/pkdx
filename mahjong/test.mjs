// node mahjong/test.mjs [局数] — index.html 内のエンジンを取り出して検証する
import fs from 'node:fs';
import assert from 'node:assert/strict';
const file = process.env.ENGINE || new URL('./index.html', import.meta.url);
let src = fs.readFileSync(file, 'utf8');
const m = src.match(/<script id="engine">([\s\S]*?)<\/script>/); if (m) src = m[1];
const MJ = new Function(src + ';return MJ')();

// "123m406p..." → 牌ID（0 は赤5、字牌は 1-7z = 東南西北白發中）
function P(str) {
  const used = new Set(), out = [];
  for (const [, ds, s] of str.matchAll(/(\d+)([mpsz])/g)) for (const d of ds) {
    const k = 'mpsz'.indexOf(s) * 9 + (d === '0' ? 5 : +d) - 1;
    let i = k * 4 + (d !== '0' && s !== 'z' && d === '5' ? 1 : 0); while (used.has(i)) i++;
    used.add(i); out.push(i);
  }
  return out;
}
const sh = s => MJ.shanten(MJ.countOf(P(s)));
assert.equal(sh('123m456p789s11122z'), -1);
assert.equal(sh('123m456p789s1112z'), 0);
assert.equal(sh('19m19p19s1234567z'), 0);
assert.equal(sh('1133m5577p99s112z'), 0);
assert.equal(sh('147m258p369s1234z'), 6); // 七対子 6 向聴
assert.deepEqual(MJ.waits(MJ.countOf(P('1112345678999p'))), [9, 10, 11, 12, 13, 14, 15, 16, 17]);
assert.deepEqual(MJ.waits(MJ.countOf(P('1111m123p456s789s'))), []); // 5枚目待ちは聴牌でない
assert.equal(MJ.waits(MJ.countOf(P('19m19p19s1234567z'))).length, 13);

const W = (hand, o = {}) => {
  const conc = P(hand), win = conc[conc.length - 1];
  return MJ.evalWin({ conc, melds: [], win, tsumo: false, seat: 28, round: 27, riichi: 0, dora: [], ura: [], ...o });
};
const names = r => r.yaku.map(y => y[0]).sort().join(' ');
const meld = (type, s) => { const t = P(s); return { type, kind: Math.min(...t) >> 2, tiles: t, from: 1 }; };
const T = (r, han, fu, total) => assert.deepEqual([r.han, r.fu, r.total], [han, fu, total], JSON.stringify(r));
T(W('234m345p456678s5m5m', { riichi: 1 }), 2, 40, 2600);                 // 立直・断幺（単騎）
T(W('23m345p456678s22p4m', { riichi: 1 }), 3, 30, 3900);                // 立直・平和・断幺
T(W('23m345p456678s22p4m', { tsumo: true }), 3, 20, 2700);              // 平和ツモ 700/1300
T(W('23m345p456678s22p4m', { tsumo: true, seat: 27 }), 3, 20, 3900);    // 親 1300 オール
T(W('1133m5577p99s11z2z2z'), 2, 25, 1600);
T(W('234m345p67s22p8s', { melds: [meld('chi', '234s')] }), 1, 30, 1000); // 喰い断
assert.equal(W('234m345p678s22p', { melds: [meld('chi', '123s')] }), null); // 役なし
T(W('123m789s11p77z7z', { melds: [meld('ankan', '9999p')] }), 3, 70, 8000);
const yk1 = (h, ...ys) => assert.equal(names(W(h)), ys.sort().join(' '), h);
yk1('112233m445566p7s7s', '二盃口');
yk1('123m123p12789s99s3s', '三色同順', '純全帯幺九');
yk1('123456789m2355p4p', '一気通貫', '平和');
yk1('222m333p44s555z77z4s', '役牌 白', '対々和', '三暗刻'); // シャンポンのロンは四暗刻にならない
yk1('111m111p111s44s23s4s', '三色同刻', '三暗刻');
yk1('123m45p789s666z22p6p', '役牌 發');
const ym = [
  ['19m19p19s12345677z', '国士無双'], ['1112345678999p5p', '九蓮宝燈'], ['555666777z23m22p4m', '大三元'],
  ['111222333z44z23m4m', '小四喜'], ['22334466888s666z', '緑一色'], ['222m333p444s555z77z', '四暗刻'],
];
for (const [h, n] of ym) { const r = W(h); assert.equal(r.yakuman, 1, h); assert.ok(names(r).includes(n), h + names(r)); }
assert.equal(W('11122233344455z').yakuman, 3);                          // 字一色・大四喜・四暗刻
assert.deepEqual([[3, 70], [4, 40], [5, 30], [6, 30], [8, 30], [11, 30], [13, 30]].map(([han, fu]) => MJ.points({ han, fu, yaku: [] }, true, false).ron), [12000, 12000, 12000, 18000, 24000, 36000, 48000]);
assert.equal(MJ.points({ han: 4, fu: 30, yaku: [] }, false, false).ron, 7700);

// 自動対局: 点数と牌の保存則、再現性、食い替え・フリテン
const N = +process.argv[2] || 300, st = { tsumo: 0, ron: 0, draw: 0, abort: 0, riichi: 0, call: 0, games: 0, deal: 0, multi: 0 }, yk = {};
let hands = 0, turns = 0; const t0 = Date.now(), place = [0, 0];
async function match(seed, levels, quiet) {
  const R = MJ.rng(seed), log = [];
  const g = new MJ.Game({
    agents: levels.map(MJ.cpu), length: seed % 2 ? 'half' : 'east', start: seed % 4,
    on(e, d) {
      const ids = g.live.concat(g.dead.slice(g.rin), ...g.P.map(p => p.hand.concat(...p.melds.map(m => m.tiles), p.river.filter(r => !r.called).map(r => r.id))));
      const gone = g.kans; // 槓で王牌に移した牌は live から抜ける
      assert.equal(new Set(ids).size, ids.length, '牌の重複'); 
      assert.ok(136 - ids.length <= gone + 1, '牌の消失');
      g.P.forEach((p, s) => { const n = p.hand.length + p.melds.length * 3; assert.ok(n === 13 || n === 14, e + n); });
      if (e === 'draw') turns++; if (e === 'riichi' && !quiet) st.riichi++; if (e === 'call' && !quiet) st.call++;
    },
  });
  for (let end = false; !end;) {
    const r = await g.playHand(R() * 2 ** 32);
    log.push(JSON.stringify(r));
    if (!quiet) { hands++; st[r.type]++; if (r.wins) { if (r.wins.length > 1) st.multi++; for (const w of r.wins) { assert.ok(w.res && w.res.total >= 1000); for (const y of w.res.yaku) yk[y[0]] = (yk[y[0]] || 0) + 1; } } }
    end = g.settle(r);
    assert.equal(g.scores.reduce((a, b) => a + b) + g.sticks * 1000, 100000);
  }
  const f = g.final(); assert.ok(Math.abs(f.reduce((a, x) => a + x.pt, 0)) < 1e-6, '順位点の合計');
  return { log: log.join(), f };
}
for (let i = 1; hands < N; i++) { st.games++; const r = await match(i, [1, 0, 1, 0]); r.f.forEach((x, n) => place[x.s % 2] += n + 1); }
assert.equal((await match(7, [1, 1, 1, 1], true)).log, (await match(7, [1, 1, 1, 1], true)).log);
console.log('OK', st, `${hands}局`, `${((Date.now() - t0) / turns).toFixed(2)}ms/巡`, '平均順位 ふつう/やさしい', place.map(x => (x / st.games / 2).toFixed(2)));
console.log(Object.entries(yk).sort((a, b) => b[1] - a[1]).map(x => x.join(':')).join(' '));
