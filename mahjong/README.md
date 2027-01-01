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

最終順位は、局の終わりの点数から残りの局を40回進めて見積もる（`finish()`）。Mortal 同士の72対局で照合（検証対象は結果の表から除外）: ラス率 予測55% / 実際55%、81% / 81%、トップ率 53% / 60%、82% / 89%。

書籍カード（`{"cards":[{"src","theme","when","text"}]}` の JSON）は、タイトルの「書籍カード」から端末に読み込む。同じ場所に `notes.json`（コミットしない）を置いてもよい。Mortal と差があり、論点（`theme`、`index.html` の `TH` のキー）と条件が合う時だけ1枚表示する。

成績は `localStorage` の `mj.games` に1戦ずつ残す。

## ライセンス

- `mortal/encoder.js`, `encoder_bg.wasm` … [Mortal](https://github.com/Equim-chan/Mortal) の libriichi を WASM 化したもの。AGPL-3.0-or-later（`mortal/LICENSE.AGPL`）。生成手順は `mortal/build_browser_encoder.py`。これと組み合わせて配信するため、`mahjong/` 全体を AGPL-3.0-or-later で提供する
- `mortal/ort*` … ONNX Runtime Web（MIT、`mortal/LICENSE.onnxruntime.MIT`）
- 重み（別途取得）… [Mortal-S42](https://huggingface.co/haor/Mortal-S42) / [ONNX 版](https://huggingface.co/xzhe121/Mortal-S42-onnx)、Apache-2.0
