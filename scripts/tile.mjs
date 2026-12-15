// Pure math for turning a Dungeondraft object into a Foundry tile.

export const MODULE_ID = "dungeondraft-pack-tiles";

/** Dungeondraft art is drawn at `pxPerCell` pixels per grid square (256 by default). */
export function tileSize(w, h, { gridSize, pxPerCell = 256, scale = 1 }) {
  const k = (gridSize / pxPerCell) * scale;
  return { width: w * k, height: h * k };
}

/** Snap a size or angle helper: rotation normalised to 0..359.99 */
export const normAngle = (deg) => ((deg % 360) + 360) % 360;

/**
 * Data for TileDocument creation.
 * center: where the middle of the picture should be, in scene pixels.
 * anchored: true when TileDocument x/y refer to the texture anchor (v14), false when they are the top-left corner.
 */
export function buildTileData({
  src, w, h, center, gridSize, pxPerCell = 256, scale = 1, rotation = 0, mirror = false,
  elevation = 0, tint = "#ffffff", sort = 0, anchored = true, flags = {},
}) {
  const { width, height } = tileSize(w, h, { gridSize, pxPerCell, scale });
  const data = {
    x: anchored ? center.x : center.x - width / 2,
    y: anchored ? center.y : center.y - height / 2,
    width,
    height,
    rotation: normAngle(rotation),
    elevation,
    sort,
    texture: { src, scaleX: mirror ? -1 : 1, scaleY: 1 },
    flags,
  };
  if (anchored) {
    data.texture.anchorX = 0.5;
    data.texture.anchorY = 0.5;
  }
  if (tint && tint.toLowerCase() !== "#ffffff") data.texture.tint = tint;
  return data;
}

/** Items that match a text query and a tag; query words are all required, case-insensitive. */
/** Words of a text: letters and digits, everything else (space, _, -, .) separates. */
const wordsOf = (text) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/**
 * One search term as a test on a single word.
 * No `*`: the whole word must be equal ("table" does not find "tablecloth").
 * `*` stands for any text: "*able" (vegetable), "table*" (tablecloth), "*tab*" (any part), "s*ol".
 */
export function termMatcher(term) {
  const t = term.toLowerCase();
  if (!t.includes("*")) return (w) => w === t;
  const re = new RegExp("^" + t.split("*").map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[\\p{L}\\p{N}]*") + "$", "u");
  return (w) => re.test(w);
}

export function filterItems(items, { query = "", tag = "", folder = "" } = {}, extra = null) {
  const matchers = query.split(/\s+/).filter((x) => x.replace(/\*/g, "")).map(termMatcher);
  return items.filter((it) => {
    if (tag && !it.t.includes(tag)) return false;
    if (folder && it.f !== folder) return false;
    if (!matchers.length) return true;
    const words = wordsOf(`${it.n} ${it.f} ${it.t.join(" ")} ${extra?.get(it) ?? ""}`);
    return matchers.every((m) => words.some(m));
  });
}

/** Most recently used first, no duplicates, at most `max` entries. entry: {pack, p} */
export function pushRecent(list, entry, max = 60) {
  const key = (e) => `${e.pack}|${e.p}`;
  return [entry, ...list.filter((e) => key(e) !== key(entry))].slice(0, max);
}

/** `n` items spread evenly over the list (all of them when there are fewer). */
export function pickEvenly(items, n) {
  if (items.length <= n) return items.slice();
  return Array.from({ length: n }, (_, i) => items[Math.floor((i * items.length) / n)]);
}

/** Size that fits inside max x max, never enlarged. */
export function fitSize(w, h, max) {
  const k = Math.min(1, max / Math.max(w, h, 1));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/**
 * Level data for a new tile. Foundry v14 tiles have a `levels` set, other versions may have a single `level`.
 * `fields` is TileDocument.schema.fields, `level` the level being viewed (canvas.level).
 */
export function levelData(fields, level) {
  if (!level?.id) return {};
  if (fields?.levels) return { levels: [level.id] };
  if (fields?.level) return { level: level.id };
  return {};
}

/** Elevation to use when the user left the field empty: the bottom of the viewed level, else 0. */
export function autoElevation(level) {
  const bottom = Number(level?.elevation?.bottom);
  return Number.isFinite(bottom) ? bottom : 0;
}

/** Default keys of the placement actions (KeyboardEvent.code, the format Foundry's key binding editor stores). */
export const KEY_ACTIONS = {
  rotateLeft: { code: "KeyQ" },
  rotateRight: { code: "KeyE" },
  mirror: { code: "KeyM" },
  scaleDown: { code: "BracketLeft" },
  scaleUp: { code: "BracketRight" },
};

/** Does the keyboard event match a binding {key, modifiers}? Modifiers must be the same set. */
export function matchBinding(binding, e) {
  if (!binding || binding.key !== e.code) return false;
  const want = new Set(binding.modifiers ?? []);
  const have = new Set([e.shiftKey && "Shift", e.ctrlKey && "Control", e.altKey && "Alt", (e.metaKey) && "Meta"].filter(Boolean));
  return want.size === have.size && [...want].every((m) => have.has(m));
}

/** Short readable name of a key code ("KeyQ" -> "Q", "BracketLeft" -> "[", "Digit1" -> "1"). */
export function keyName(code) {
  const map = { BracketLeft: "[", BracketRight: "]", Comma: ",", Period: ".", Minus: "-", Equal: "=", Semicolon: ";", Quote: "'", Backquote: "`", Slash: "/", Backslash: "\\" };
  return map[code] ?? String(code).replace(/^(Key|Digit|Numpad)/, (m) => (m === "Numpad" ? "Num " : ""));
}
