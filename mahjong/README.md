# ひとり麻雀

CPU 3人と打つ4人リーチ麻雀。`index.html` だけでも遊べ、`mortal/` と一緒に http(s) で配信すると、麻雀AI Mortal が CPU と解説役になる。ホーム画面に追加すればオフラインで動く。

- `index.html` … 対局エンジン（`<script id="engine">`）と画面
- `mortal/mortal.mjs` … エンジンと Mortal の接続、モデルの検証・保存。`worker.mjs` … 推論
- `sw.js` … オフライン用。`mortal/` を変更したら `V` を上げる
- 検証: `node mahjong/test.mjs 500` / `node mahjong/test-mortal.mjs 15`（Mortal の合法手との突き合わせ）

モデル（Mortal-S42 の `model.onnx`、43,673,425 bytes）は同梱しない。利用者が画面から選び、SHA-256 を確認して端末に保存する。

## 定量比較（シミュレーション）

`rollout()` は、見えていない牌を公開情報と矛盾しないように配り直し、候補の手を選んだあと局の終わりまで打つ。画面では候補ごとに同じ400通りの配り方で比べ、和了率・放銃率・局収支を出す。

Mortal 同士の自動対局と照合した結果（調整に使っていない358局面）: 和了率 予測23.5% / 実際23.5%、放銃率 10.6% / 12.0%、局収支 +409 / +364（±251）。個々の局面で「誰に放銃するか」を当てる力は弱い（放銃の相関はほぼ0）。

最終順位は、局の終わりの点数から残りの局を40回進めて見積もる（`finish()`）。元の表は Mortal 同士の3000局。483対局の5分割交差検証で、ラス率 予測52% / 実際52%、81% / 77%、トップ率 52% / 47%、82% / 86%。

解説では、リーチ・点差・場・ドラ・赤・供託を1つずつ外して Mortal に聞き直し（`whatIf()`）、推奨が変わる条件と、比較相手との評価値の差の半分以上を生んでいる条件だけを理由として書く。先に条件を変えずに聞き直し、元の推奨と一致した時だけ使う。

局の計算は、Mortal 同士の対局で予測と実際を照合している（守備の調整に使っていない1640局）: 和了 22.9% / 実際21.2%、放銃 13.0% / 12.1%、流局 15.2% / 14.3%。ラス率は帯ごとに 9% / 12%、21% / 19%、29% / 34%、61% / 58%、88% / 87%。中盤の和了率はまだ高めに出る。

放銃の読み（`ronP()`）は、捨て牌・鳴き・見えている枚数などの特徴のロジスティック回帰。Mortal 同士の4935局・約3.6万局面で、相手の実際の待ち牌を正解にして学習した。配り直す相手の待ち（`readHands()`）と、計算の打ち手の守備（`SIMW`・`SIMR`）に使う。比べている2候補の差が誤差の範囲なら1600回まで増やす。

書籍カード（`{"cards":[{"src","theme","when","text"}]}` の JSON）は、タイトルの「書籍カード」から端末に読み込む。同じ場所に `notes.json`（コミットしない）を置いてもよい。Mortal と差があり、論点（`theme`、`index.html` の `TH` のキー）と条件が合う時だけ1枚表示する。

成績は `localStorage` の `mj.games` に1戦ずつ残す。

## ライセンス

- `mortal/encoder.js`, `encoder_bg.wasm` … [Mortal](https://github.com/Equim-chan/Mortal) の libriichi を WASM 化したもの。AGPL-3.0-or-later（`mortal/LICENSE.AGPL`）。生成手順は `mortal/build_browser_encoder.py`。これと組み合わせて配信するため、`mahjong/` 全体を AGPL-3.0-or-later で提供する
- `mortal/ort*` … ONNX Runtime Web（MIT、`mortal/LICENSE.onnxruntime.MIT`）
- 重み（別途取得）… [Mortal-S42](https://huggingface.co/haor/Mortal-S42) / [ONNX 版](https://huggingface.co/xzhe121/Mortal-S42-onnx)、Apache-2.0
