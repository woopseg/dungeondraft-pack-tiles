// Light entry point that every user loads: settings and two small hooks.
// The browser window, the pack indexes and the thumbnails are only loaded for the GM (gm.mjs, on demand).

const MODULE_ID = "dungeondraft-pack-tiles";

const openBrowser = async () => (await import("./gm.mjs")).openBrowser();

Hooks.once("init", () => {
  const reg = (key, data) => game.settings.register(MODULE_ID, key, data);
  reg("rootDir", { name: "DDPT.Settings.RootDir.Name", hint: "DDPT.Settings.RootDir.Hint", scope: "world", config: true, restricted: true, type: String, default: "dd-pack-tiles" });
  reg("source", { name: "DDPT.Settings.Source.Name", hint: "DDPT.Settings.Source.Hint", scope: "world", config: true, restricted: true, type: String, default: "data" });
  reg("pxPerCell", { name: "DDPT.Settings.PxPerCell.Name", hint: "DDPT.Settings.PxPerCell.Hint", scope: "world", config: true, restricted: true, type: Number, default: 256, range: { min: 32, max: 1024, step: 1 } });
  reg("snap", { name: "DDPT.Settings.Snap.Name", scope: "client", config: false, type: Boolean, default: true });
  reg("rotateStep", { name: "DDPT.Settings.RotateStep.Name", hint: "DDPT.Settings.RotateStep.Hint", scope: "client", config: true, type: Number, default: 15, range: { min: 1, max: 90, step: 1 } });

  // Placement keys: editable in Configure Controls (Game Settings > Configure Controls > Dungeondraft Pack Tiles).
  const kb = (action, name, code) => game.keybindings.register(MODULE_ID, action, {
    name, editable: [{ key: code, modifiers: [] }], restricted: true, precedence: CONST.KEYBINDING_PRECEDENCE?.NORMAL,
  });
  kb("rotateLeft", "DDPT.Keys.RotateLeft", "KeyQ");
  kb("rotateRight", "DDPT.Keys.RotateRight", "KeyE");
  kb("mirror", "DDPT.Keys.Mirror", "KeyM");
  kb("scaleDown", "DDPT.Keys.ScaleDown", "BracketLeft");
  kb("scaleUp", "DDPT.Keys.ScaleUp", "BracketRight");

  // The settings menu entry is a tiny stand-in that opens the real window on demand.
  class OpenBrowserMenu extends foundry.applications.api.ApplicationV2 {
    async render() {
      await openBrowser();
      return this;
    }
  }
  game.settings.registerMenu(MODULE_ID, "open", {
    name: "DDPT.Title", label: "DDPT.Open", hint: "DDPT.Settings.Open.Hint", icon: "fa-solid fa-cubes", restricted: true, type: OpenBrowserMenu,
  });
});

Hooks.once("ready", async () => {
  if (!game.user.isGM) return; // players load nothing else from this module
  const gm = await import("./gm.mjs");
  gm.initGM();
});

// A button in the Tiles toolbar (GM only). Written defensively: the shape of `controls` differs between versions.
Hooks.on("getSceneControlButtons", (controls) => {
  try {
    if (!game.user?.isGM) return;
    const group = Array.isArray(controls) ? controls.find((c) => c.name === "tiles") : controls.tiles;
    if (!group) return;
    const tool = { name: "ddpt", title: "DDPT.Title", icon: "fa-solid fa-cubes", button: true, order: 99, visible: true, onChange: () => openBrowser(), onClick: () => openBrowser() };
    if (Array.isArray(group.tools)) group.tools.push(tool);
    else group.tools[tool.name] = tool;
  } catch (e) {
    console.warn(`${MODULE_ID} | could not add the toolbar button, use the module settings instead`, e);
  }
});
