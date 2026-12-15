// Everything that only the GM needs. Loaded on demand by main.mjs.
import { MODULE_ID } from "./tile.mjs";
import { makeBrowserClass } from "./app.mjs";
import { addRecent } from "./recent.mjs";
import * as placement from "./place.mjs";

let Browser = null;
let instance = null;
let ready = false;

function injectStyles() {
  if (document.getElementById("ddpt-styles")) return;
  const link = document.createElement("link");
  link.id = "ddpt-styles";
  link.rel = "stylesheet";
  link.href = foundry.utils.getRoute(`modules/${MODULE_ID}/styles/ddpt.css`);
  document.head.append(link);
}

export function initGM() {
  if (ready) return;
  ready = true;
  injectStyles();
  Browser = makeBrowserClass();
  placement.setOnPlaced(addRecent);
  Hooks.on("canvasTearDown", () => placement.stop());
  const mod = game.modules.get(MODULE_ID);
  if (mod) mod.api = { open: openBrowser, stop: placement.stop };
}

export async function openBrowser() {
  if (!game.user.isGM) return ui.notifications.warn(game.i18n.localize("DDPT.GMOnly"));
  try {
    if (!ready) initGM();
    // One window object for the whole session: a closed ApplicationV2 can be rendered again, and
    // creating a second one with the same id is what used to leave the button dead after closing.
    instance ??= new Browser();
    if (instance.minimized) await instance.maximize();
    await instance.render({ force: true });
    instance.bringToFront?.();
  } catch (err) {
    console.error(`${MODULE_ID} | could not open the window`, err);
    instance = null; // start from a fresh window next time
    ui.notifications.error(game.i18n.format("DDPT.OpenFailed", { error: err.message }));
  }
}
