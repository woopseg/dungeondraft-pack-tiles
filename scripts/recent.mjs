import { MODULE_ID, pushRecent } from "./tile.mjs";

// Recently placed assets of this GM. Kept in memory and saved in the user's own data
// (a user flag), so the list follows the GM to other devices and survives restarts.
let list = null;
let timer = null;

export function getRecent() {
  if (!list) {
    const saved = game.user.getFlag(MODULE_ID, "recent");
    list = Array.isArray(saved) ? saved : [];
  }
  return list;
}

export function addRecent(pack, item) {
  list = pushRecent(getRecent(), { pack: pack.id, p: item.p });
  clearTimeout(timer);
  timer = setTimeout(() => game.user.setFlag(MODULE_ID, "recent", list).catch(() => {}), 2000);
}

export function clearRecent() {
  list = [];
  clearTimeout(timer);
  return game.user.unsetFlag(MODULE_ID, "recent").catch(() => {});
}
