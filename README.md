# Dungeondraft Pack Tiles

Foundry VTT v13/v14, any game system. Browse Dungeondraft asset packs (`.dungeondraft_pack`) and place their **objects** on a scene as tiles. No external server. !!! Bring your own paks, no packs are provided alongside the module !!!

## Use
1. Enable the module. As GM open the Tiles toolbar and press the cubes button, or Game Settings > Configure Settings > Dungeondraft Pack Tiles > Open browser.
2. **Import from folder**: pick the folder that holds your packs. Tick the packs and press *Import selected*. The module reads each pack in your browser and uploads the object pictures to `dd-pack-tiles/` in your Foundry data (set the folder and file source in the module settings). Importing again skips files that are already uploaded.
3. Pick an asset and click on the map. Keys while placing: Q/E rotate, M mirror, [ ] scale, Shift = no snap, Esc or right-click to stop. The window has elevation, scale, tint (for colorable objects), snap, random rotation/mirror and foreground options.

## Cache and previews (0.2.0)
* **Players load nothing from the module's data.** Only a tiny `main.mjs` (settings and a toolbar hook) runs for them. The browser window, the pack indexes, the thumbnails and the stylesheet are loaded for the GM only.
* **Recently used.** The assets you place are remembered in the GM's own user data (so the list follows you to other devices) and shown in *Recently used*, the first entry of the pack list. Packs do not have to be opened or imported again.
* **Imported packs stay on the server.** Importing again only fills in what is missing. The indexes are kept in memory while the page is open; the reload button re-reads them.
* **Previews.** Import makes a small thumbnail of every object (the grid shows thumbnails, not the full pictures) and a *contents sheet* of the pack, a mosaic of up to 36 objects, shown above the grid. Packs imported with 0.1.0 have no previews: import them again, no pictures are re-uploaded.

## What is supported
* Objects only (`textures/objects`), with the pack's tags and the Colorable flag. Walls, paths, terrain, patterns, tilesets, lights and shadows are not imported.
* Godot 3 packs (what Dungeondraft writes). Art size is 256 px per grid square by default, changeable in the settings.

## Notes
* The picture files are copied into your Foundry data folder so that every player can see the tiles. Keep them private if the pack's licence forbids redistribution.
* Tests: `node --test tests/logic.test.mjs`. Set `DDPACK=/path/to/pack.dungeondraft_pack` to also test against a real pack.
