// Reader for Godot 3 PCK archives (format version 1), which is what .dungeondraft_pack files are.
// Pure JS: works in the browser and in node. `read(offset, length)` returns the bytes
// (ArrayBuffer or Uint8Array) and may be backed by Blob.slice().arrayBuffer().

export class PckError extends Error {}

const MAGIC = 0x43504447; // "GDPC" little endian
const HEADER = 88; // magic, version, 3 x engine version, 16 reserved ints, file count
const CHUNK = 256 * 1024;

const u8 = (b) => (b instanceof Uint8Array ? b : new Uint8Array(b));
const decoder = new TextDecoder("utf-8");

/** @returns {Promise<{path:string, offset:number, size:number}[]>} */
export async function parsePck(read) {
  const head = u8(await read(0, HEADER));
  if (head.length < HEADER) throw new PckError("File is too small to be a Dungeondraft pack");
  const hv = new DataView(head.buffer, head.byteOffset, head.byteLength);
  if (hv.getUint32(0, true) !== MAGIC) throw new PckError("Not a Godot PCK / Dungeondraft pack file");
  const version = hv.getUint32(4, true);
  if (version !== 1) throw new PckError(`Unsupported PCK format version ${version} (Dungeondraft packs use version 1)`);
  const count = hv.getUint32(84, true);

  let buf = new Uint8Array(0);
  let p = 0; // read position inside buf
  let bufStart = HEADER; // absolute file offset of buf[0]

  const need = async (n) => {
    while (buf.length - p < n) {
      const abs = bufStart + buf.length;
      const next = u8(await read(abs, CHUNK));
      if (!next.length) throw new PckError("Unexpected end of file while reading the file table");
      const merged = new Uint8Array(buf.length - p + next.length);
      merged.set(buf.subarray(p));
      merged.set(next, buf.length - p);
      bufStart += p;
      buf = merged;
      p = 0;
    }
  };

  const entries = [];
  for (let i = 0; i < count; i++) {
    await need(4);
    const len = new DataView(buf.buffer, buf.byteOffset + p, 4).getUint32(0, true);
    if (len > 4096) throw new PckError("Corrupt file table (path too long)");
    await need(4 + len + 8 + 8 + 16);
    p += 4;
    let path = decoder.decode(buf.subarray(p, p + len));
    const nul = path.indexOf("\0");
    if (nul !== -1) path = path.slice(0, nul);
    p += len;
    const dv = new DataView(buf.buffer, buf.byteOffset + p, 16);
    const offset = Number(dv.getBigUint64(0, true));
    const size = Number(dv.getBigUint64(8, true));
    p += 16 + 16; // offset + size, then md5
    entries.push({ path, offset, size });
  }
  return entries;
}

export async function readEntry(read, entry) {
  const bytes = u8(await read(entry.offset, entry.size));
  if (bytes.length !== entry.size) throw new PckError(`Short read for ${entry.path}`);
  return bytes;
}

export const decodeText = (bytes) => decoder.decode(bytes).replace(/^﻿/, "");
