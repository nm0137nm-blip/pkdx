// node mahjong/test-mortal.mjs [対局数] [開始シード] — 全局面で、Mortal(libriichi) の合法手とエンジンの合法手を突き合わせる
import fs from 'node:fs';
import init from './mortal/encoder.js';
import { Table, candidates } from './mortal/mortal.mjs';
const MJ = new Function(fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8').match(/<script id="engine">([\s\S]*?)<\/script>/)[1] + ';return MJ')();
const w = await init({ module_or_path: fs.readFileSync(new URL('./mortal/encoder_bg.wasm', import.meta.url)) });
const N = +process.argv[2] || 20, from = +process.argv[3] || 1; let n = 0, bad = 0, empty = 0; const kinds = {};
for (let i = from; i < from + N; i++) {
  const R = MJ.rng(i * 31), T = new Table(w), cpu = [MJ.cpu(1), MJ.cpu(0)];
  const agent = (g, s, o) => {
    const mine = [...candidates(g, s, o).keys()].sort((a, b) => a - b).join(), his = T.legal(g.actor(s)).join(); n++;
    // 待ち牌を自分で4枚使い切った形のリーチは、libriichi だけが認める（アプリでは両方が認めた手だけを使う）。その形であることを確かめて別に数える
    const c = MJ.countOf(g.P[s].hand), dead = o.type === 'turn' && !o.riichi.length && his === [...mine.split(','), '37'].sort((a, b) => a - b).join() && MJ.shanten(c, g.P[s].melds.length) <= 0 && g.P[s].hand.every(i => !g.waitsOf(s, i).length);
    if (dead) { empty++; return cpu[s % 2](g, s, o); }
    if (mine !== his && !o.chankan && !o.ronOnly) { bad++; const d = [...new Set([...mine.split(','), ...his.split(',')])].filter(x => mine.split(',').includes(x) !== his.split(',').includes(x)).join('/'); const key = o.type + ':' + d + (o.mode || ''); kinds[key] = (kinds[key] || 0) + 1; if (bad < 4) console.log(key, 'engine', mine, 'libriichi', his, g.P[s].hand.map(MJ.mjai).join(' '), JSON.stringify(g.P[s].melds), 'riichi', g.P[s].riichi, 'live', g.live.length); }
    // 珍しい手（カン・鳴き）も混ぜて幅広く通す
    if (R() < .25) { if (o.ankan?.length) return { a: 'ankan', k: o.ankan[0] }; if (o.kakan?.length) return { a: 'kakan', id: o.kakan[0] }; if (o.minkan) return { a: 'minkan', tiles: o.minkan }; if (o.chi?.length) return { a: 'chi', tiles: o.chi[R() * o.chi.length | 0] }; if (o.ron) return null; }
    return cpu[s % 2](g, s, o);
  };
  const g = new MJ.Game({ agents: [agent, agent, agent, agent], mj: e => T.feed(e), length: 'half', start: i % 4 });
  for (let end = false; !end;) end = g.settle(await g.playHand(R() * 2 ** 32));
}
console.log(bad ? 'NG' : 'OK', `${n}局面 不一致${bad}（待ち牌を使い切ったリーチ ${empty}）`, kinds); process.exit(bad ? 1 : 0);
