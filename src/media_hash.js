// Real pixel / frame hashing. Chromium decodes the media here in the renderer,
// the bytes are hashed by Node in the main process (WebCrypto has no SHA3).

// Hashed data = width, height (4 bytes each) + RGBA, so 2x8 and 4x4 images differ
async function hashPixels(width, height, rgba, algorithm) {
  const data = new Uint8Array(8 + rgba.length);
  const header = new DataView(data.buffer);
  header.setUint32(0, width);
  header.setUint32(4, height);
  data.set(rgba, 8);

  const result = await window.api.hashBytes({ data, algorithm });
  if (!result.success) throw new Error(result.error);
  return result.hash;
}

// Read pixels through WebGL: a 2D canvas premultiplies alpha and would
// change the colour values of semi-transparent pixels
function readRGBA(bitmap) {
  const gl = new OffscreenCanvas(1, 1).getContext('webgl2');
  if (!gl) throw new Error('WebGL not available');

  try {
    const { width, height } = bitmap;
    const max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    if (width > max || height > max) throw new Error(`Image is larger than ${max}px`);

    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D,
      gl.getParameter(gl.TEXTURE_BINDING_2D), 0);

    const pixels = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    if (gl.getError() !== gl.NO_ERROR) throw new Error('Could not read image pixels');
    return pixels;
  } finally {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

async function computePixelHash(file, algorithm) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  } catch (err) {
    throw new Error('This image format cannot be decoded');
  }

  try {
    const { width, height } = bitmap;
    return { width, height, hash: await hashPixels(width, height, readRGBA(bitmap), algorithm) };
  } finally {
    bitmap.close();
  }
}

function waitFor(video, eventName) {
  return new Promise((resolve, reject) => {
    const done = error => {
      clearTimeout(timer);
      video.removeEventListener(eventName, onEvent);
      video.removeEventListener('error', onError);
      error ? reject(error) : resolve();
    };
    const onEvent = () => done();
    const onError = () => done(new Error('This video format/codec cannot be decoded'));
    const timer = setTimeout(() => done(new Error('Video took too long to decode')), 30000);
    video.addEventListener(eventName, onEvent);
    video.addEventListener('error', onError);
  });
}

// Hash `count` frames spread evenly over the video
async function sampleFrames(file, count, onFrame) {
  const video = document.createElement('video');
  const url = URL.createObjectURL(file);
  video.muted = true;
  video.preload = 'auto';

  try {
    const loaded = waitFor(video, 'loadeddata');
    video.src = url;
    await loaded;

    // Screen recordings often lack a duration until you seek past the end
    if (!Number.isFinite(video.duration)) {
      const ended = waitFor(video, 'seeked');
      video.currentTime = 1e101;
      await ended;
    }
    const { duration, videoWidth: width, videoHeight: height } = video;
    if (!width || !height) throw new Error('No video track found');
    if (!Number.isFinite(duration) || duration <= 0) throw new Error('Video duration is unknown');

    const frames = [];
    for (let i = 0; i < count; i++) {
      const time = duration * (i + 0.5) / count;
      const seeked = waitFor(video, 'seeked');
      video.currentTime = time;
      await seeked;
      frames.push(await onFrame(video, width, height, time));
    }
    return frames;
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

// Hash `count` frames spread evenly over the video
function computeFrameHashes(file, algorithm, count = 5) {
  let context;
  return sampleFrames(file, count, async (video, width, height, time) => {
    context = context || new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
    context.drawImage(video, 0, 0, width, height);
    const rgba = context.getImageData(0, 0, width, height).data;
    return { time, hash: await hashPixels(width, height, rgba, algorithm) };
  });
}

// pHash: shrink to 32x32 gray, take the low frequencies of a DCT, compare with the median.
// Images that look alike get codes that differ in only a few of the 64 bits.
function perceptualHash(source, width, height) {
  // halve repeatedly before the final resize, so detail is averaged and not skipped
  let current = source, w = width, h = height;
  while (w > 64 && h > 64) {
    w = Math.floor(w / 2);
    h = Math.floor(h / 2);
    const half = new OffscreenCanvas(w, h);
    half.getContext('2d').drawImage(current, 0, 0, w, h);
    current = half;
  }
  const context = new OffscreenCanvas(32, 32).getContext('2d', { willReadFrequently: true });
  context.fillStyle = '#fff';
  context.fillRect(0, 0, 32, 32);
  context.drawImage(current, 0, 0, 32, 32);
  const data = context.getImageData(0, 0, 32, 32).data;
  const gray = Array.from({ length: 1024 }, (_, i) => 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]);

  const cos = Array.from({ length: 8 }, (_, u) => Array.from({ length: 32 }, (_, x) => Math.cos((2 * x + 1) * u * Math.PI / 64)));
  const low = [];
  for (let v = 0; v < 8; v++) {
    for (let u = 0; u < 8; u++) {
      let sum = 0;
      for (let y = 0; y < 32; y++) {
        for (let x = 0; x < 32; x++) sum += gray[y * 32 + x] * cos[u][x] * cos[v][y];
      }
      low.push(sum);
    }
  }
  const sorted = low.slice(1).sort((a, b) => a - b);
  const median = sorted[31];
  const bits = low.map(value => value > median + 1e-6 ? '1' : '0').join('');
  return BigInt('0b' + bits).toString(16).padStart(16, '0');
}

function hammingDistance(a, b) {
  let x = BigInt('0x' + a) ^ BigInt('0x' + b);
  let count = 0;
  for (; x; x &= x - 1n) count++;
  return count;
}

const computeFrameFingerprint = (file, count) =>
  sampleFrames(file, count, (video, width, height) => perceptualHash(video, width, height));
