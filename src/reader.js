// Web Worker: reads the text in camera frames, away from the page's own thread.
import * as ort from 'onnxruntime-web';
import { PaddleOcrService } from 'ppu-paddle-ocr/web';

const at = (name) => new URL(`./ocr/${name}`, self.location.href).href;
ort.env.wasm.wasmPaths = at('');

const service = new PaddleOcrService({
  model: { detection: at('detect.onnx'), recognition: at('recognize.onnx'), charactersDictionary: at('characters.txt') },
  // Wide crops matter: with narrower ones, digital displays lose digits.
  detection: { maxSideLength: 640, paddingHorizontal: 1.2, paddingVertical: 0.6 },
  recognition: { minimumConfidence: 0.6 },
  session: { executionProviders: ['wasm'], graphOptimizationLevel: 'all' },
});

const ready = service.initialize().then(
  () => self.postMessage({ type: 'ready' }),
  (e) => self.postMessage({ type: 'failed', message: String(e?.message ?? e) }),
);

let canvas;
self.onmessage = async ({ data: { frame } }) => {
  await ready;
  try {
    canvas ??= new OffscreenCanvas(frame.width, frame.height);
    if (canvas.width !== frame.width) canvas.width = frame.width;
    if (canvas.height !== frame.height) canvas.height = frame.height;
    canvas.getContext('2d', { willReadFrequently: true }).drawImage(frame, 0, 0);
    frame.close();
    const result = await service.recognize(canvas, { noCache: true });
    const items = result.lines.flat().map(({ text, box }) => ({ text, box }));
    self.postMessage({ type: 'text', items });
  } catch (e) {
    self.postMessage({ type: 'text', items: [], error: String(e?.message ?? e) });
  }
};
