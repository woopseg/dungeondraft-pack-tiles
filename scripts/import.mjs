import { readPack, slug, pngSize } from "./pack.mjs";
import { readEntry } from "./pck.mjs";
import { MODULE_ID, fitSize, pickEvenly } from "./tile.mjs";

const FP = () => foundry.applications.apps?.FilePicker?.implementation ?? globalThis.FilePicker;

const THUMB = 128; // longest side of a thumbnail, in pixels
const SHEET_COLS = 6;
const SHEET_ROWS = 6;
const SHEET_CELL = 96;

export const settings = () => ({
  source: game.settings.get(MODULE_ID, "source") || "data",
  root: (game.settings.get(MODULE_ID, "rootDir") || "dd-pack-tiles").replace(/^\/+|\/+$/g, ""),
});

const blobReader = (blob) => async (offset, length) => blob.slice(offset, offset + length).arrayBuffer();

/** Quick look into a pack (name and number of objects) without importing it. */
export async function inspectPack(file) {
  const pack = await readPack(blobReader(file));
  return { name: pack.info.name, author: pack.info.author, count: pack.objects.length };
}

async function ensureDir(source, path) {
  let current = "";
  for (const part of path.split("/").filter(Boolean)) {
    current = current ? `${current}/${part}` : part;
    try {
      await FP().createDirectory(source, current, {});
    } catch (e) {
      /* the folder already exists */
    }
  }
}

async function listFiles(source, dir) {
  try {
    const res = await FP().browse(source, dir);
    return new Set(res.files.map((f) => decodeURIComponent(f.split("/").pop())));
  } catch (e) {
    return new Set();
  }
}

async function upload(source, dir, name, data, type) {
  const file = new File([data], name, { type });
  const res = await FP().upload(source, dir, file, {}, { notify: false });
  return !!res && res.status !== "error";
}

const toBlob = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));

/** Small picture of an object. Falls back to PNG when the browser cannot encode WebP. */
async function makeThumb(bytes, type) {
  const bmp = await createImageBitmap(new Blob([bytes], { type }));
  const { w, h } = fitSize(bmp.width, bmp.height, THUMB);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d").drawImage(bmp, 0, 0, w, h);
  const full = { w: bmp.width, h: bmp.height };
  bmp.close?.();
  let blob = await toBlob(canvas, "image/webp", 0.82);
  let ext = "webp";
  if (!blob || blob.type !== "image/webp") {
    blob = await toBlob(canvas, "image/png");
    ext = "png";
  }
  return { blob, ext, full };
}

/** One picture showing a sample of the pack's objects, so the whole pack can be seen at a glance. */
async function makeSheet(samples) {
  const canvas = document.createElement("canvas");
  canvas.width = SHEET_COLS * SHEET_CELL;
  canvas.height = SHEET_ROWS * SHEET_CELL;
  const ctx = canvas.getContext("2d");
  let i = 0;
  for (const blob of samples) {
    const bmp = await createImageBitmap(blob);
    const { w, h } = fitSize(bmp.width, bmp.height, SHEET_CELL - 8);
    const cx = (i % SHEET_COLS) * SHEET_CELL + SHEET_CELL / 2;
    const cy = Math.floor(i / SHEET_COLS) * SHEET_CELL + SHEET_CELL / 2;
    ctx.drawImage(bmp, Math.round(cx - w / 2), Math.round(cy - h / 2), w, h);
    bmp.close?.();
    i++;
  }
  return toBlob(canvas, "image/webp", 0.85);
}

const MIME = { png: "image/png", webp: "image/webp", jpg: "image/jpeg", jpeg: "image/jpeg" };

/**
 * Unpack the objects of one pack into the Foundry data folder, make thumbnails and a contents sheet,
 * and write index.json next to them. Files already on the server are not uploaded again,
 * so an interrupted import can be repeated.
 */
export async function importPack(blob, { onProgress = () => {}, concurrency = 4 } = {}) {
  const { source, root } = settings();
  const read = blobReader(blob);
  const pack = await readPack(read);
  const packDir = `${root}/${slug(pack.info.name)}-${slug(pack.info.id)}`;

  // unique target path for every object
  const used = new Set();
  const items = pack.objects.map((o) => {
    const folder = o.folder.split("/").map((s) => slug(s)).filter(Boolean).join("/");
    const base = slug(o.name);
    const make = (suffix) => `${folder ? folder + "/" : ""}${base}${suffix}`;
    let name = make("");
    for (let i = 2; used.has(name.toLowerCase()); i++) name = make(`_${i}`);
    used.add(name.toLowerCase());
    return { o, folder, name };
  });

  await ensureDir(source, packDir);
  const dirKey = (kind, folder) => `${packDir}/${kind}${folder ? "/" + folder : ""}`;
  const existing = new Map();
  for (const kind of ["objects", "thumbs"]) {
    for (const folder of new Set(items.map((i) => i.folder))) {
      const d = dirKey(kind, folder);
      await ensureDir(source, d);
      existing.set(d, await listFiles(source, d));
    }
  }

  const stats = { total: items.length, done: 0, uploaded: 0, skipped: 0, failed: 0 };
  const index = [];
  const thumbBlobs = new Map(); // item path -> thumbnail blob, for the contents sheet
  let next = 0;
  const put = async (dir, fileName, data, type) => {
    if (existing.get(dir)?.has(fileName)) return "skipped";
    if (!(await upload(source, dir, fileName, data, type))) throw new Error("upload refused");
    return "uploaded";
  };

  const worker = async () => {
    while (next < items.length) {
      const { o, folder, name } = items[next++];
      try {
        const bytes = await readEntry(read, o.entry);
        const type = MIME[o.ext] ?? "image/png";
        const th = await makeThumb(bytes, type);
        const size = pngSize(bytes) ?? th.full;
        const fileName = `${name.split("/").pop()}.${o.ext}`;
        const result = await put(dirKey("objects", folder), fileName, bytes, type);
        const thumbName = `${name.split("/").pop()}.${th.ext}`;
        await put(dirKey("thumbs", folder), thumbName, th.blob, th.blob.type);
        stats[result]++;
        const p = `objects/${folder ? folder + "/" : ""}${fileName}`;
        thumbBlobs.set(p, th.blob);
        index.push({ n: o.name, f: o.folder, p, th: `thumbs/${folder ? folder + "/" : ""}${thumbName}`, w: size.w, h: size.h, t: o.tags, c: o.colorable });
      } catch (e) {
        console.warn(`${MODULE_ID} | ${o.rel}`, e);
        stats.failed++;
      }
      stats.done++;
      onProgress({ ...stats });
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));

  index.sort((a, b) => (a.f + "/" + a.n).localeCompare(b.f + "/" + b.n, undefined, { numeric: true }));

  let sheet = null;
  try {
    const samples = pickEvenly(index, SHEET_COLS * SHEET_ROWS).map((i) => thumbBlobs.get(i.p)).filter(Boolean);
    if (samples.length) {
      const sheetBlob = await makeSheet(samples);
      if (sheetBlob && (await upload(source, packDir, "contents.webp", sheetBlob, sheetBlob.type))) sheet = "contents.webp";
    }
  } catch (e) {
    console.warn(`${MODULE_ID} | could not make the contents sheet`, e);
  }

  const doc = { version: 2, name: pack.info.name, id: pack.info.id, author: pack.info.author, packVersion: pack.info.version, dir: packDir, sheet, items: index };
  if (!(await upload(source, packDir, "index.json", new TextEncoder().encode(JSON.stringify(doc)), "application/json"))) {
    throw new Error("Could not save index.json: check that you may upload files and that the source and folder in the module settings are correct");
  }
  return { doc, stats };
}

/** All imported packs, read from index.json files under the root folder. */
export async function loadPacks() {
  const { source, root } = settings();
  let dirs = [];
  try {
    dirs = (await FP().browse(source, root)).dirs;
  } catch (e) {
    return [];
  }
  const packs = [];
  for (const dir of dirs) {
    try {
      const res = await fetch(foundry.utils.getRoute(`${dir}/index.json`), { cache: "no-store" });
      if (!res.ok) continue;
      const doc = await res.json();
      if ((doc?.version === 1 || doc?.version === 2) && Array.isArray(doc.items)) packs.push(doc);
    } catch (e) {
      /* not one of ours */
    }
  }
  return packs.sort((a, b) => a.name.localeCompare(b.name));
}
