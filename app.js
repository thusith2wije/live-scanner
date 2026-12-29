import { findNumbers, NumberTracker } from './numbers.js';

const MIN_DIGITS = 2;      // Numbers with fewer digits are ignored. Raise to cut clutter.
const FRAME_SIZE = 960;    // Longest side sent to the reader. Lower is faster, higher reads smaller text.

const $ = (id) => document.getElementById(id);
const video = $('video');
const tracker = new NumberTracker();
const tagElements = new Map();

let worker = null;
let readerReady = false;
let readerError = '';
let stream = null;
let cameraId = null;
let session = 0;           // Goes up whenever the camera starts or stops.
let frozen = false;
let keepSpaces = false;
let frameSize = null;
let toastTimer = 0;

$('open').onclick = () => { startReader(); openCamera(); };

// ---- Text reader ----

let onText = null;
function startReader() {
  if (worker) return;
  readerError = '';
  worker = new Worker('reader.js', { type: 'module' });
  const fail = (message) => {
    console.error('Text reader failed:', message);
    readerError = 'The text reader could not load. Check your connection and reload the page.';
    showStatus();
  };
  worker.onerror = (e) => fail(e.message);
  worker.onmessage = ({ data }) => {
    if (data.type === 'ready') { readerReady = true; showStatus(); }
    else if (data.type === 'failed') fail(data.message);
    else {
      if (data.error) console.error('Could not read a frame:', data.error);
      onText?.(data.items);
    }
  };
}

const readFrame = (frame) => new Promise((resolve) => {
  onText = resolve;
  worker.postMessage({ frame }, [frame]);
});

// ---- Camera ----

async function openCamera() {
  const mine = ++session;
  $('message').hidden = true;
  if (!navigator.mediaDevices?.getUserMedia) {
    return showStart(window.isSecureContext
      ? 'This browser cannot use the camera. Try Chrome, Edge, Safari or Firefox.'
      : 'The camera only works on a secure address. Open this page with https://');
  }
  try {
    const next = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        ...(cameraId ? { deviceId: { exact: cameraId } } : { facingMode: { ideal: 'environment' } }),
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
    });
    if (mine !== session) return next.getTracks().forEach((t) => t.stop());
    stream = next;
    video.srcObject = stream;
    $('start').hidden = true;
    $('scanner').hidden = false;
    setFrozen(false);
    await video.play();
    await showCameraButtons();
    showStatus();
    scan(mine);
  } catch (e) {
    if (mine !== session) return;
    closeCamera();
    const problems = {
      NotAllowedError: 'Camera access is blocked. Allow the camera for this site in your browser settings, then try again.',
      NotFoundError: 'No camera was found on this device.',
      NotReadableError: 'Another app is using the camera. Close it, then try again.',
    };
    showStart(problems[e.name] ?? `The camera could not start. ${e.message}`);
  }
}

function closeCamera() {
  session++;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video.srcObject = null;
  tracker.clear();
  drawTags();
}

function showStart(message) {
  $('scanner').hidden = true;
  $('start').hidden = false;
  $('message').textContent = message;
  $('message').hidden = false;
}

async function showCameraButtons() {
  const track = stream.getVideoTracks()[0];
  cameraId = track.getSettings().deviceId ?? cameraId;
  $('light').hidden = !track.getCapabilities?.().torch;
  $('light').setAttribute('aria-pressed', 'false');
  $('switch').hidden = (await cameras()).length < 2;
}

const cameras = async () =>
  (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');

// Turn the camera off while the page is hidden, and back on after.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && stream && !frozen) closeCamera();
  else if (!document.hidden && !stream && !$('scanner').hidden) openCamera();
});

// ---- Scan loop ----

async function scan(mine) {
  while (mine === session) {
    if (!readerReady || frozen || !video.videoWidth) {
      await new Promise((r) => setTimeout(r, 100));
      continue;
    }
    const began = performance.now();
    const scale = Math.min(1, FRAME_SIZE / Math.max(video.videoWidth, video.videoHeight));
    const size = { width: Math.round(video.videoWidth * scale), height: Math.round(video.videoHeight * scale) };
    let frame;
    try {
      frame = await createImageBitmap(video, { resizeWidth: size.width, resizeHeight: size.height, resizeQuality: 'medium' });
    } catch {
      await new Promise((r) => setTimeout(r, 100));
      continue;
    }
    const items = await readFrame(frame);
    if (mine !== session) return;
    const now = performance.now();
    // Frozen mid-read: this result still belongs to the picture on screen.
    frameSize = size;
    tracker.update(items.flatMap((i) => findNumbers(i, MIN_DIGITS)), now, Math.max(700, (now - began) * 2.5));
    drawTags();
    await new Promise(requestAnimationFrame);
  }
}

// ---- Tags on the picture ----

function drawTags() {
  const shown = frameSize ? tracker.visible : [];
  const view = $('view').getBoundingClientRect();
  const seen = new Set();
  for (const { id, text, box } of shown) {
    seen.add(id);
    let tag = tagElements.get(id);
    if (!tag) {
      tag = document.createElement('button');
      tag.className = 'tag';
      tag.append(document.createElement('i'), document.createElement('b'));
      tag.onclick = () => copy(tag.lastChild.textContent);
      tagElements.set(id, tag);
      $('tags').append(tag);
    }
    // Same math as object-fit: cover.
    const scale = Math.max(view.width / frameSize.width, view.height / frameSize.height);
    const dx = (view.width - frameSize.width * scale) / 2;
    const dy = (view.height - frameSize.height * scale) / 2;
    tag.style.left = `${box.x * scale + dx - 4}px`;
    tag.style.top = `${box.y * scale + dy - 4}px`;
    tag.firstChild.style.width = `${Math.max(44, box.width * scale + 8)}px`;
    tag.firstChild.style.height = `${box.height * scale + 8}px`;
    tag.lastChild.textContent = text;
    tag.setAttribute('aria-label', `Copy ${text}`);
  }
  for (const [id, tag] of tagElements) {
    if (!seen.has(id)) { tag.remove(); tagElements.delete(id); }
  }
}
addEventListener('resize', drawTags);

async function copy(shown) {
  const text = keepSpaces ? shown : shown.replaceAll(' ', '');
  try {
    await navigator.clipboard.writeText(text);
    navigator.vibrate?.(30);
    toast(`Copied ${text}`);
  } catch {
    toast('Copying was blocked by the browser.');
  }
}

// ---- Controls and messages ----

function toast(message) {
  $('status').textContent = message;
  $('status').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastTimer = 0; showStatus(); }, 2000);
}

function showStatus() {
  if (toastTimer && !readerError) return;
  const message = readerError || (readerReady ? '' : 'Loading the text reader. The first time can take a minute.');
  $('status').textContent = message;
  $('status').hidden = !message;
}

function setFrozen(value) {
  frozen = value;
  $('freeze').textContent = frozen ? 'Resume' : 'Freeze';
}

$('freeze').onclick = () => {
  setFrozen(!frozen);
  if (frozen) video.pause();
  else video.play();
};

$('spaces').onclick = () => {
  keepSpaces = !keepSpaces;
  $('spaces').setAttribute('aria-pressed', keepSpaces);
};

$('light').onclick = async () => {
  const on = $('light').getAttribute('aria-pressed') !== 'true';
  try {
    await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on }] });
    $('light').setAttribute('aria-pressed', on);
  } catch {
    toast('The light could not be turned on.');
  }
};

$('switch').onclick = async () => {
  const list = await cameras();
  const next = list[(list.findIndex((c) => c.deviceId === cameraId) + 1) % list.length];
  closeCamera();
  cameraId = next.deviceId;
  openCamera();
};
