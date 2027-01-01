// 推論ワーカー。外部との通信はしない
import * as ort from './ort.min.mjs';
ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false; ort.env.wasm.wasmPaths = new URL('./', import.meta.url).href;
let ses = null, queue = Promise.resolve();
async function run({ model, obs, mask }) {
  if (model) { // iPhone のメモリ制限に合わせた省メモリ設定
    ses = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'], graphOptimizationLevel: 'basic', enableCpuMemArena: false, enableMemPattern: false });
    return null;
  }
  const r = await ses.run({ obs: new ort.Tensor('float32', obs, [1, 1012, 34]), mask: new ort.Tensor('bool', mask, [1, 46]) });
  return Float32Array.from(r.q.data);
}
self.onmessage = ({ data }) => { queue = queue.then(() => run(data)).then(q => postMessage({ id: data.id, q }), e => postMessage({ id: data.id, error: String(e?.message || e).slice(0, 200) })); };
