import { MODULE_ID, buildTileData, tileSize, normAngle, levelData, autoElevation, KEY_ACTIONS, matchBinding, keyName } from "./tile.mjs";

/** Values the browser window edits and the placement reads. */
export const opts = { elevation: null, tint: "#ffffff", foreground: false, randomRotate: false, randomMirror: false, scale: 100 };

const get = (k) => game.settings.get(MODULE_ID, k);
// The map element. `canvas.app.canvas` does not exist in v14, the element is <canvas id="board">.
const isBoard = (e) => e.target instanceof HTMLCanvasElement && (e.target.id === "board" || e.target === canvas.app?.view || e.target === canvas.app?.canvas);
const isField = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || e.target?.isContentEditable;

let state = null; // { pack, item, rotation, mirror, scale, sprite, listeners }
let onChange = () => {};
let onPlaced = () => {};

export const isPlacing = () => !!state;
export const setOnChange = (fn) => { onChange = fn; };
export const setOnPlaced = (fn) => { onPlaced = fn; };

const srcOf = (pack, item) => `${pack.dir}/${item.p}`;

function snapped(point, free) {
  if (free || !get("snap")) return point;
  try {
    const M = CONST.GRID_SNAPPING_MODES;
    return canvas.grid.getSnappedPoint(point, { mode: M.CENTER | M.VERTEX | M.EDGE_MIDPOINT });
  } catch (e) {
    return point;
  }
}

function size() {
  return tileSize(state.item.w, state.item.h, {
    gridSize: canvas.grid.size,
    pxPerCell: get("pxPerCell"),
    scale: (state.scale * opts.scale) / 100,
  });
}

function drawGhost() {
  if (!state?.sprite) return;
  const { width, height } = size();
  const s = state.sprite;
  s.width = width;
  s.height = height;
  s.scale.x = Math.abs(s.scale.x) * (state.mirror ? -1 : 1);
  s.angle = state.rotation;
  s.tint = opts.tint ? Number.parseInt(opts.tint.replace("#", ""), 16) || 0xffffff : 0xffffff;
}

function pointer(e) {
  const p = canvas.canvasCoordinatesFromClient({ x: e.clientX, y: e.clientY });
  return snapped(p, e.shiftKey);
}

function onMove(e) {
  if (!state?.sprite || !isBoard(e)) return;
  const p = pointer(e);
  state.sprite.position.set(p.x, p.y);
  state.sprite.visible = true;
}

async function createTile(center) {
  const fields = foundry.documents.TileDocument.schema.fields;
  const anchored = !!fields.texture?.fields?.anchorX;
  const sort = Math.max(0, ...canvas.scene.tiles.map((t) => t.sort ?? 0)) + 1;
  const data = buildTileData({
    src: srcOf(state.pack, state.item),
    w: state.item.w,
    h: state.item.h,
    center,
    gridSize: canvas.grid.size,
    pxPerCell: get("pxPerCell"),
    scale: (state.scale * opts.scale) / 100,
    rotation: state.rotation,
    mirror: state.mirror,
    elevation: Number.isFinite(Number(opts.elevation)) && opts.elevation !== null && opts.elevation !== "" ? Number(opts.elevation) : autoElevation(canvas.level),
    tint: state.item.c ? opts.tint : "#ffffff",
    sort,
    anchored,
    flags: { [MODULE_ID]: { pack: state.pack.id, item: state.item.p } },
  });
  if (opts.foreground && fields.overhead) data.overhead = true;
  const lv = levelData(fields, canvas.level);
  const withLevel = Object.keys(lv).length ? { ...data, ...lv } : data;
  try {
    await canvas.scene.createEmbeddedDocuments("Tile", [withLevel]);
  } catch (err) {
    if (withLevel === data) throw err;
    console.warn(`${MODULE_ID} | placing on the current level failed, placing without it`, err);
    await canvas.scene.createEmbeddedDocuments("Tile", [data]);
  }
}

function afterPlace() {
  if (opts.randomRotate) state.rotation = Math.floor(Math.random() * 24) * 15;
  if (opts.randomMirror) state.mirror = Math.random() < 0.5;
  drawGhost();
}

async function onDown(e) {
  if (!state || !isBoard(e)) return;
  if (e.button === 2) {
    e.preventDefault();
    e.stopImmediatePropagation();
    stop();
    return;
  }
  if (e.button !== 0) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  const c = pointer(e);
  try {
    await createTile(c);
    onPlaced(state.pack, state.item);
    afterPlace();
  } catch (err) {
    console.error(`${MODULE_ID} |`, err);
    notifyError(game.i18n.format("DDPT.PlaceFailed", { error: err.message }));
  }
}

const notifyError = (m) => globalThis.ui.notifications.error(m);

/** The bindings of one action: what the player set in Configure Controls, else the default. */
function bindingsOf(action) {
  let list;
  try { list = game.keybindings?.get(MODULE_ID, action); } catch { /* not registered */ }
  if (Array.isArray(list)) return list; // an empty list means the player removed the key on purpose
  const def = KEY_ACTIONS[action];
  return [{ key: def.code, modifiers: [] }];
}

const pressed = (action, e) => bindingsOf(action).some((b) => matchBinding(b, e));

/** Text for the hint line, e.g. "Q/E rotate, M mirror, [ ] scale". */
export function keysHint() {
  const names = (a) => bindingsOf(a).map((b) => [...(b.modifiers ?? []), keyName(b.key)].join("+")).join(" / ") || "–";
  return game.i18n.format("DDPT.Hint", {
    rotate: `${names("rotateLeft")} / ${names("rotateRight")}`,
    mirror: names("mirror"),
    scale: `${names("scaleDown")} / ${names("scaleUp")}`,
  });
}

function onKey(e) {
  if (!state || isField(e)) return;
  const step = Number(get("rotateStep")) || 15;
  let handled = true;
  if (e.key === "Escape") stop();
  else if (pressed("rotateLeft", e)) state.rotation = normAngle(state.rotation - step);
  else if (pressed("rotateRight", e)) state.rotation = normAngle(state.rotation + step);
  else if (pressed("mirror", e)) state.mirror = !state.mirror;
  else if (pressed("scaleDown", e)) state.scale = Math.max(0.1, state.scale * 0.9);
  else if (pressed("scaleUp", e)) state.scale = Math.min(10, state.scale * 1.1);
  else handled = false;
  if (!handled) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (state) drawGhost();
}

const blockContext = (e) => { if (state && isBoard(e)) e.preventDefault(); };

export async function start(pack, item) {
  stop();
  if (!canvas.ready || !canvas.scene) return notifyError(game.i18n.localize("DDPT.NoScene"));
  let sprite = null;
  try {
    const texture = await foundry.canvas.loadTexture(srcOf(pack, item));
    sprite = new PIXI.Sprite(texture);
    sprite.anchor.set(0.5);
    sprite.alpha = 0.65;
    sprite.eventMode = "none";
    sprite.visible = false;
    canvas.interface.addChild(sprite);
  } catch (err) {
    console.error(`${MODULE_ID} |`, err);
    sprite?.destroy?.();
    return notifyError(game.i18n.format("DDPT.StartFailed", { error: err.message }));
  }
  state = { pack, item, rotation: 0, mirror: false, scale: 1, sprite };
  drawGhost();
  window.addEventListener("pointermove", onMove, true);
  window.addEventListener("pointerdown", onDown, true);
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("contextmenu", blockContext, true);
  onChange(true, item);
}

export function stop() {
  if (!state) return;
  window.removeEventListener("pointermove", onMove, true);
  window.removeEventListener("pointerdown", onDown, true);
  window.removeEventListener("keydown", onKey, true);
  window.removeEventListener("contextmenu", blockContext, true);
  state.sprite?.destroy?.();
  state = null;
  onChange(false, null);
}

/** The window changed elevation, tint or scale: redraw the ghost. */
export const refreshGhost = () => { if (state) drawGhost(); };
