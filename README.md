# Number Scanner for the web

Open the page, allow the camera, point it at a number, tap the number to copy it.
Works on phones and laptops. Reading happens in the browser: no picture is sent
anywhere, and the page loads nothing from other sites.

## Try it on your laptop

You need Node.js. In this folder, run:

    npm start

Open http://localhost:8080 and press Open camera. Opening `index.html` by
double-clicking it will not work, because browsers block the camera there.

## Put it online for your phone

Phones only allow the camera on an https:// address. Any static web host that
gives you https works.

- Netlify: go to https://app.netlify.com/drop and drop this whole folder.
- Cloudflare Pages: create a project with Direct Upload and upload this folder.
- GitHub Pages: push this folder to a repository and turn on Pages. It works,
  but ignores `_headers`, so reading can be slower.

Open the address on your phone, then use Add to Home Screen in the browser's
menu if you want an icon.

## Files

| File | Job |
| --- | --- |
| `index.html` | The page and its styles |
| `app.js` | Camera, buttons, tap to copy. `MIN_DIGITS` and `FRAME_SIZE` are at the top |
| `numbers.js` | Decides what counts as a number, removes flicker |
| `reader.js` | The text reader, built from `src/reader.js`. Do not edit it |
| `ocr/` | The AI models and the engine that runs them |
| `_headers` | Lets the reader use several processor cores (Netlify and Cloudflare) |

Run `npm test` after changing `numbers.js`. After changing `src/reader.js`, run
`npm install` and `npm run build`.

## Licenses

PP-OCRv4 models from PaddleOCR (Apache 2.0), packaged by @gutenye/ocr-models
(MIT). ppu-paddle-ocr (MIT). ONNX Runtime Web (MIT).
