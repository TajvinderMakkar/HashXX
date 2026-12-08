// Detect a file's type from its first bytes, not just its extension
const fs = require('fs/promises');

const at = (head, offset, text) => head.toString('latin1', offset, offset + text.length) === text;

function sniff(head) {
  if (at(head, 0, '\x89PNG') || at(head, 0, '\xFF\xD8\xFF') || at(head, 0, 'GIF8')) return 'image';
  if (at(head, 0, 'BM') && head.length > 10 && head.readUInt32LE(6) === 0) return 'image';
  if (at(head, 0, 'RIFF')) {
    if (at(head, 8, 'WEBP')) return 'image';
    if (at(head, 8, 'WAVE')) return 'audio';
    if (at(head, 8, 'AVI ')) return 'video';
  }
  if (at(head, 4, 'ftyp')) {
    if (at(head, 8, 'M4A')) return 'audio';
    return /^(heic|heix|mif1|avif)/.test(head.toString('latin1', 8, 12)) ? 'image' : 'video';
  }
  if (at(head, 0, '\x1A\x45\xDF\xA3')) return 'video';
  if (at(head, 0, 'ID3') || at(head, 0, 'fLaC') || at(head, 0, 'OggS')) return 'audio';
  if (at(head, 0, '%PDF')) return 'document';
  if (at(head, 0, 'PK\x03\x04') || at(head, 0, 'Rar!') || at(head, 0, '7z\xBC\xAF') || at(head, 0, '\x1F\x8B')) return 'archive';
  if (at(head, 0, 'MZ\x90\x00')) return 'executable';
  return null; // unknown: keep what the extension says
}

// Returns one category (or null) per path; 32 files are read at a time
async function detectTypes(paths) {
  const results = new Array(paths.length).fill(null);
  let next = 0;

  await Promise.all(Array.from({ length: 32 }, async () => {
    while (next < paths.length) {
      const i = next++;
      let handle;
      try {
        handle = await fs.open(paths[i], 'r');
        const head = Buffer.alloc(16);
        const { bytesRead } = await handle.read(head, 0, 16, 0);
        results[i] = sniff(head.subarray(0, bytesRead));
      } catch (err) {
        // unreadable files are reported when they are hashed
      } finally {
        await handle?.close();
      }
    }
  }));

  return results;
}

module.exports = { detectTypes };
