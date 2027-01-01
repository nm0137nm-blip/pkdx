# ひとり麻雀

CPU 3人と打つ4人リーチ麻雀。`index.html` だけでも遊べ、`mortal/` と一緒に http(s) で配信すると、麻雀AI Mortal が CPU と解説役になる。ホーム画面に追加すればオフラインで動く。

- `index.html` … 対局エンジン（`<script id="engine">`）と画面
- `mortal/mortal.mjs` … エンジンと Mortal の接続、モデルの検証・保存。`worker.mjs` … 推論
- `sw.js` … オフライン用。`mortal/` を変更したら `V` を上げる
- 検証: `node mahjong/test.mjs 500` / `node mahjong/test-mortal.mjs 15`（Mortal の合法手との突き合わせ）

モデル（Mortal-S42 の `model.onnx`、43,673,425 bytes）は同梱しない。利用者が画面から選び、SHA-256 を確認して端末に保存する。

## ライセンス

- `mortal/encoder.js`, `encoder_bg.wasm` … [Mortal](https://github.com/Equim-chan/Mortal) の libriichi を WASM 化したもの。AGPL-3.0-or-later（`mortal/LICENSE.AGPL`）。生成手順は `mortal/build_browser_encoder.py`。これと組み合わせて配信するため、`mahjong/` 全体を AGPL-3.0-or-later で提供する
- `mortal/ort*` … ONNX Runtime Web（MIT、`mortal/LICENSE.onnxruntime.MIT`）
- 重み（別途取得）… [Mortal-S42](https://huggingface.co/haor/Mortal-S42) / [ONNX 版](https://huggingface.co/xzhe121/Mortal-S42-onnx)、Apache-2.0
