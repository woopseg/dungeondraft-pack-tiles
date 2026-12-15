import { MODULE_ID, filterItems } from "./tile.mjs";
import { importPack, inspectPack, loadPacks } from "./import.mjs";
import { getRecent, clearRecent } from "./recent.mjs";
import * as placement from "./place.mjs";

const PAGE = 300;
const RECENT = "__recent__";
const ALL = "__all__";
const t = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

// Indexes of the imported packs stay in memory while the page is open, so reopening the window is instant.
// The refresh button and a finished import clear this cache.
let cachedPacks = null;
const getPacks = async () => (cachedPacks ??= await loadPacks());
export const dropPackCache = () => { cachedPacks = null; };

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v !== undefined && v !== null && v !== false) node[k] = v;
  }
  for (const c of children.flat()) if (c != null) node.append(c);
  return node;
}

/** Built lazily so that ApplicationV2 exists when the class is defined. */
export function makeBrowserClass() {
  const { ApplicationV2 } = foundry.applications.api;

  return class DungeondraftBrowser extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: "ddpt-browser",
      classes: ["ddpt"],
      tag: "div",
      window: { title: "DDPT.Title", icon: "fa-solid fa-cubes", resizable: true },
      position: { width: 600, height: 700 },
    };

    packs = [];
    packId = null;
    filter = { query: "", tag: "", folder: "" };
    shown = PAGE;
    loaded = false;
    status = "";

    get pack() {
      return this.packs.find((p) => p.id === this.packId) ?? null;
    }

    /** What the grid shows: [{pack, item}], either one pack or the recently used assets of all packs. */
    entries() {
      if (this.packId === RECENT) {
        const out = [];
        for (const r of getRecent()) {
          const pack = this.packs.find((p) => p.id === r.pack);
          const item = pack?.items.find((i) => i.p === r.p);
          if (item) out.push({ pack, item });
        }
        return out;
      }
      if (this.packId === ALL) return this.packs.flatMap((pack) => pack.items.map((item) => ({ pack, item })));
      const pack = this.pack;
      return pack ? pack.items.map((item) => ({ pack, item })) : [];
    }

    recentCount() {
      return getRecent().filter((r) => this.packs.find((p) => p.id === r.pack)?.items.some((i) => i.p === r.p)).length;
    }

    async _renderHTML() {
      if (!this.loaded) {
        this.packs = await getPacks();
        this.loaded = true;
        const valid = this.packId === RECENT || this.packId === ALL || this.pack;
        if (!valid) this.packId = getRecent().length ? RECENT : (this.packs[0]?.id ?? null);
      }
      return this.build();
    }

    _replaceHTML(result, content) {
      content.replaceChildren(result);
    }

    _onRender() {
      placement.setOnChange((active, item) => {
        this.status = active ? t("DDPT.Placing", { name: item.n }) : "";
        const bar = this.element?.querySelector(".ddpt-status");
        if (bar) bar.textContent = this.status || placement.keysHint();
        this.element?.querySelectorAll(".ddpt-item.active").forEach((b) => b.classList.remove("active"));
      });
    }

    async _onClose() {
      placement.setOnChange(() => {});
      this.loaded = false; // reread the (cached) pack list on the next open
      this.root = null;
    }

    changePack(id) {
      this.packId = id;
      this.filter = { query: "", tag: "", folder: "" };
      this.shown = PAGE;
      const search = this.root?.querySelector(".ddpt-search");
      if (search) search.value = "";
      this.refreshControls();
      this.refreshSheet();
      this.refreshGrid();
    }

    build() {
      const root = el("div", { class: "ddpt-root" });

      const importInput = el("input", {
        type: "file", multiple: true, hidden: true, accept: ".dungeondraft_pack",
        onchange: (e) => this.onFiles(e.target.files),
      });
      const folderInput = el("input", {
        type: "file", multiple: true, hidden: true,
        onchange: (e) => this.onFiles(e.target.files),
      });
      folderInput.webkitdirectory = true;

      const options = [];
      if (this.packs.length) {
        options.push(el("option", { value: RECENT, selected: this.packId === RECENT, textContent: `★ ${t("DDPT.Recent")} (${this.recentCount()})` }));
        const total = this.packs.reduce((n, p) => n + p.items.length, 0);
        options.push(el("option", { value: ALL, selected: this.packId === ALL, textContent: `🔍 ${t("DDPT.AllPacks")} (${total})` }));
        for (const p of this.packs) options.push(el("option", { value: p.id, selected: p.id === this.packId, textContent: `${p.name} (${p.items.length})` }));
      } else {
        options.push(el("option", { textContent: t("DDPT.NoPacks") }));
      }

      const toolbar = el("div", { class: "ddpt-toolbar" },
        el("select", { class: "ddpt-pack", onchange: (e) => this.changePack(e.target.value) }, options),
        el("button", { type: "button", title: t("DDPT.ImportFolderHint"), onclick: () => folderInput.click() }, el("i", { class: "fa-solid fa-folder-open" }), " ", t("DDPT.ImportFolder")),
        el("button", { type: "button", title: t("DDPT.ImportFilesHint"), onclick: () => importInput.click() }, el("i", { class: "fa-solid fa-file-import" })),
        el("button", { type: "button", title: t("DDPT.Refresh"), onclick: async () => { dropPackCache(); this.loaded = false; await this.render(); } }, el("i", { class: "fa-solid fa-rotate" })),
        importInput, folderInput);

      const filters = el("div", { class: "ddpt-filters" },
        el("input", { type: "search", class: "ddpt-search", placeholder: t("DDPT.Search"), value: this.filter.query, oninput: (e) => { this.filter.query = e.target.value; this.shown = PAGE; this.refreshGrid(); } }),
        el("select", { class: "ddpt-tag", onchange: (e) => { this.filter.tag = e.target.value; this.shown = PAGE; this.refreshGrid(); } }),
        el("select", { class: "ddpt-folder", onchange: (e) => { this.filter.folder = e.target.value; this.shown = PAGE; this.refreshGrid(); } }));

      const sheet = el("details", { class: "ddpt-sheet", hidden: true });
      const importPanel = el("div", { class: "ddpt-import", hidden: true });
      const grid = el("div", { class: "ddpt-grid" });
      const opts = this.buildOptions();
      const status = el("div", { class: "ddpt-status" }, this.status || placement.keysHint());

      root.append(toolbar, filters, sheet, importPanel, grid, opts, status);
      this.root = root;
      queueMicrotask(() => { this.refreshControls(); this.refreshSheet(); this.refreshGrid(); });
      return root;
    }

    buildOptions() {
      const o = placement.opts;
      const num = (key, label, extra = {}) => el("label", {}, label, el("input", { type: "number", value: o[key], ...extra, oninput: (e) => { o[key] = Number(e.target.value); placement.refreshGhost(); } }));
      return el("div", { class: "ddpt-options" },
        el("label", {}, t("DDPT.Elevation"), el("input", { type: "number", step: 1, placeholder: t("DDPT.Auto"), title: t("DDPT.ElevationHint"), value: o.elevation ?? "", oninput: (e) => { o.elevation = e.target.value === "" ? null : Number(e.target.value); } })),
        num("scale", t("DDPT.Scale"), { step: 5, min: 5 }),
        el("label", {}, t("DDPT.Tint"), el("input", { type: "color", value: o.tint, oninput: (e) => { o.tint = e.target.value; placement.refreshGhost(); } })),
        el("label", {}, el("input", { type: "checkbox", checked: game.settings.get(MODULE_ID, "snap"), onchange: (e) => game.settings.set(MODULE_ID, "snap", e.target.checked) }), t("DDPT.Snap")),
        el("label", {}, el("input", { type: "checkbox", checked: o.randomRotate, onchange: (e) => { o.randomRotate = e.target.checked; } }), t("DDPT.RandomRotate")),
        el("label", {}, el("input", { type: "checkbox", checked: o.randomMirror, onchange: (e) => { o.randomMirror = e.target.checked; } }), t("DDPT.RandomMirror")),
        foundry.documents.TileDocument.schema.fields.overhead
          ? el("label", {}, el("input", { type: "checkbox", checked: o.foreground, onchange: (e) => { o.foreground = e.target.checked; } }), t("DDPT.Foreground"))
          : null);
    }

    refreshControls() {
      const tagSel = this.root?.querySelector(".ddpt-tag");
      const folderSel = this.root?.querySelector(".ddpt-folder");
      if (!tagSel || !folderSel) return;
      const items = this.entries().map((e) => e.item);
      const tags = [...new Set(items.flatMap((i) => i.t))].sort();
      const folders = [...new Set(items.map((i) => i.f).filter(Boolean))].sort();
      tagSel.replaceChildren(el("option", { value: "", textContent: t("DDPT.AllTags") }), ...tags.map((x) => el("option", { value: x, textContent: x, selected: x === this.filter.tag })));
      folderSel.replaceChildren(el("option", { value: "", textContent: t("DDPT.AllFolders") }), ...folders.map((x) => el("option", { value: x, textContent: x, selected: x === this.filter.folder })));
      tagSel.hidden = tags.length === 0;
      folderSel.hidden = folders.length === 0;
    }

    /** The mini preview of the whole pack (contents sheet made at import time). */
    refreshSheet() {
      const box = this.root?.querySelector(".ddpt-sheet");
      if (!box) return;
      const pack = this.pack;
      if (this.packId === RECENT || this.packId === ALL || !pack?.sheet) {
        box.hidden = true;
        return;
      }
      box.hidden = false;
      box.replaceChildren(
        el("summary", {}, t("DDPT.Contents")),
        el("img", { src: foundry.utils.getRoute(`${pack.dir}/${pack.sheet}`), alt: pack.name, loading: "lazy" }));
    }

    refreshGrid() {
      const grid = this.root?.querySelector(".ddpt-grid");
      if (!grid) return;
      const all = this.entries();
      if (!all.length) {
        grid.replaceChildren(el("p", { class: "ddpt-empty" }, this.packId === RECENT ? t("DDPT.RecentEmpty") : t("DDPT.Empty")));
        return;
      }
      const keep = new Set(filterItems(all.map((e) => e.item), this.filter, this.packId === ALL ? new Map(all.map((e) => [e.item, e.pack.name])) : null));
      const entries = all.filter((e) => keep.has(e.item));
      const nodes = entries.slice(0, this.shown).map(({ pack, item }) =>
        el("button", { type: "button", class: "ddpt-item", title: `${this.packId === ALL || this.packId === RECENT ? pack.name + " / " : ""}${item.n}${item.t.length ? " — " + item.t.join(", ") : ""}`, onclick: (ev) => this.pick(pack, item, ev.currentTarget) },
          el("img", { loading: "lazy", src: foundry.utils.getRoute(`${pack.dir}/${item.th ?? item.p}`), alt: item.n }),
          el("span", {}, item.n),
          this.packId === ALL ? el("small", { class: "ddpt-from" }, pack.name) : null));
      if (entries.length > this.shown) {
        nodes.push(el("button", { type: "button", class: "ddpt-more", onclick: () => { this.shown += PAGE; this.refreshGrid(); } }, t("DDPT.ShowMore", { n: entries.length - this.shown })));
      }
      if (!entries.length) nodes.push(el("p", { class: "ddpt-empty" }, t("DDPT.NoMatch")));
      if (this.packId === RECENT) {
        nodes.push(el("button", { type: "button", class: "ddpt-more", onclick: async () => { await clearRecent(); this.loaded = false; await this.render(); } }, t("DDPT.ClearRecent")));
      }
      grid.replaceChildren(...nodes);
    }

    async pick(pack, item, button) {
      this.element?.querySelectorAll(".ddpt-item.active").forEach((b) => b.classList.remove("active"));
      await placement.start(pack, item);
      if (placement.isPlacing()) button.classList.add("active");
    }

    async onFiles(fileList) {
      const files = [...fileList].filter((f) => /\.dungeondraft_pack$/i.test(f.name));
      const panel = this.root.querySelector(".ddpt-import");
      panel.hidden = false;
      panel.replaceChildren();
      if (!files.length) {
        panel.append(el("p", {}, t("DDPT.NoPackFiles")));
        return;
      }
      const rows = [];
      for (const file of files) {
        const row = { file, box: el("input", { type: "checkbox", checked: true }), label: el("span", {}, file.name), info: el("span", { class: "ddpt-info" }) };
        try {
          const info = await inspectPack(file);
          row.label.textContent = `${info.name} — ${t("DDPT.Objects", { n: info.count })}`;
        } catch (e) {
          row.label.textContent = `${file.name} — ${e.message}`;
          row.box.checked = false;
          row.box.disabled = true;
        }
        rows.push(row);
        panel.append(el("label", { class: "ddpt-row" }, row.box, row.label, row.info));
      }
      const go = el("button", { type: "button", onclick: async () => {
        go.disabled = true;
        for (const row of rows.filter((r) => r.box.checked)) {
          row.info.textContent = t("DDPT.Importing");
          try {
            const { doc, stats } = await importPack(row.file, {
              onProgress: (s) => { row.info.textContent = `${s.done}/${s.total}`; },
            });
            row.info.textContent = t("DDPT.ImportDone", { up: stats.uploaded, skip: stats.skipped, fail: stats.failed });
            this.packId = doc.id;
          } catch (e) {
            console.error(`${MODULE_ID} |`, e);
            row.info.textContent = e.message;
          }
        }
        go.disabled = false;
        dropPackCache();
        this.loaded = false;
        ui.notifications.info(t("DDPT.ImportFinished"));
        await this.render();
      } }, el("i", { class: "fa-solid fa-download" }), " ", t("DDPT.Import"));
      panel.append(go);
    }
  };
}
