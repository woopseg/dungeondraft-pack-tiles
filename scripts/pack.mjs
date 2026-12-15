import { parsePck, readEntry, decodeText, PckError } from "./pck.mjs";

const IMAGE = /\.(png|webp|jpe?g)$/i;
const OBJECTS = "textures/objects/";

/** Safe file or folder name for the Foundry data directory. */
export function slug(text, fallback = "x") {
  const s = String(text ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[_.]+|[_.]+$/g, "")
    .slice(0, 80);
  return s || fallback;
}

/** Width and height of a PNG from its header, or null for other formats. */
export function pngSize(bytes) {
  if (bytes.length < 24 || bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { w: dv.getUint32(16), h: dv.getUint32(20) };
}

/**
 * Read the structure of a .dungeondraft_pack.
 * Objects only: walls, paths, terrain and so on are ignored.
 */
export async function readPack(read) {
  const entries = await parsePck(read);
  const packJson = entries.find((e) => /^res:\/\/packs\/[^/]+\/pack\.json$/.test(e.path));
  if (!packJson) throw new PckError("pack.json was not found in this file");
  const root = packJson.path.slice(0, -"pack.json".length);
  const rawId = root.split("/")[3];

  let info = {};
  try {
    info = JSON.parse(decodeText(await readEntry(read, packJson)));
  } catch (e) {
    /* unreadable pack.json: fall back to the folder id */
  }
  info = {
    name: String(info.name || rawId),
    id: String(info.id || rawId),
    author: String(info.author || ""),
    version: String(info.version ?? ""),
  };

  // tag -> list of object paths (relative to the pack root); "Colorable" is a flag, not a category
  const tagsEntry = entries.find((e) => e.path === `${root}data/default.dungeondraft_tags`);
  const tagsOf = new Map();
  const colorable = new Set();
  if (tagsEntry) {
    try {
      const tags = JSON.parse(decodeText(await readEntry(read, tagsEntry))).tags ?? {};
      for (const [tag, list] of Object.entries(tags)) {
        for (const rel of list) {
          if (tag.toLowerCase() === "colorable") colorable.add(rel);
          else {
            if (!tagsOf.has(rel)) tagsOf.set(rel, []);
            tagsOf.get(rel).push(tag);
          }
        }
      }
    } catch (e) {
      /* broken tags file: objects are still usable without tags */
    }
  }

  const objects = entries
    .filter((e) => e.path.startsWith(root + OBJECTS) && IMAGE.test(e.path))
    .map((entry) => {
      const rel = entry.path.slice(root.length);
      const inner = rel.slice(OBJECTS.length);
      const slash = inner.lastIndexOf("/");
      const folder = slash === -1 ? "" : inner.slice(0, slash);
      const file = inner.slice(slash + 1);
      return {
        entry,
        rel,
        folder,
        name: file.replace(/\.[^.]+$/, ""),
        ext: (file.match(/\.([^.]+)$/)?.[1] ?? "png").toLowerCase(),
        tags: tagsOf.get(rel) ?? [],
        colorable: colorable.has(rel),
      };
    })
    .sort((a, b) => (a.folder + "/" + a.name).localeCompare(b.folder + "/" + b.name, undefined, { numeric: true }));

  const preview = entries.find((e) => e.path === `${root}preview.png`) ?? null;
  return { info, root, entries, objects, preview };
}
