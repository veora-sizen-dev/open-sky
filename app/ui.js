// Small builders shared by Opensky's windows. Text always goes in as text, so
// a page, a file name or an AI reply can't add markup to these windows.
const icon = (body) => {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "i");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = body;
  return svg;
};
const icons = {
  go: '<path d="m9.5 6 6 6-6 6"/>',
  mic: '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  back: '<path d="m14.5 6-6 6 6 6"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="2.5" fill="currentColor" stroke="none"/>',
  gear: '<path d="M4 7h7m4 0h5M4 17h3m4 0h9"/><circle cx="13" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>',
  send: '<path d="M12 19V5m-6 6 6-6 6 6"/>',
  close: '<path d="m7 7 10 10M17 7 7 17"/>',
  chat: '<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.500 2.500H11l-4.500 4v-4A2.500 2.500 0 0 1 4 13.500z"/><path d="M8.500 10h7"/>',
  here: '<rect x="3" y="5" width="18" height="11" rx="2"/><path d="M1.500 19.500h21M10 10.500v-1a2 2 0 0 1 4 0v1M9.500 10.500h5v3h-5z"/>',
  server:
    '<rect x="3.500" y="4" width="17" height="6.500" rx="2"/><rect x="3.500" y="13.500" width="17" height="6.500" rx="2"/><path d="M7 7.25h.01M7 16.750h.01M11 7.25h6M11 16.750h6"/>',
  lock: '<rect x="5" y="10.500" width="14" height="9.500" rx="2.500"/><path d="M8 10.500V8a4 4 0 0 1 8 0v2.500"/>',
  key: '<circle cx="8" cy="15" r="4.500"/><path d="m11.500 11.500 8-8M16 7l3 3"/>',
};
const draw = (name) => icon(icons[name]);

// h("button.btn.pri", { onclick }, "Continue")
function h(name, props, ...children) {
  const [tag, ...classes] = name.split(".");
  const node = document.createElement(tag || "div");
  if (classes.length) node.className = classes.join(" ");
  if (tag === "button") node.type = "button";
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key.startsWith("on")) node[key] = value;
    else if (key === "style") node.style.cssText = value;
    else node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.flat().filter((c) => c != null && c !== false));
  return node;
}
const platformName = (platform) =>
  platform === "darwin" ? "mac" : platform === "win32" ? "win" : "linux";
// Corner shapes follow the system. Only macOS uses the round ones.
function setPlatform(platform) {
  document.documentElement.classList.add(platformName(platform));
  if (platform !== "darwin") document.documentElement.classList.add("win");
}
const btn = (kind, text, onclick, props) =>
  h("button.btn." + kind, { onclick, ...props }, text);
const two = (...buttons) => h(".two", null, ...buttons);
const round = (kind, label, name, onclick, props) =>
  h(
    "button.rnd" + (kind && "." + kind),
    { "aria-label": label, title: label, onclick, ...props },
    draw(name),
  );
const words = (title, detail, warn) =>
  h(
    "div",
    null,
    title,
    detail && h("small" + (warn ? ".warn" : ""), null, detail),
  );
// A row that opens something. It shows its current value.
const opens = (title, detail, onclick, { value, warn, ...props } = {}) =>
  h(
    "button.ln",
    { onclick, ...props },
    words(title, detail, warn),
    h("span.r", null, value, draw("go")),
  );
const row = (title, detail, right, status) =>
  h(
    ".ln",
    null,
    status && h("span.st." + status),
    words(title, detail),
    right && h("span.r", null, right),
  );
// The whole row flips the switch. If saving fails it flips back and says why.
function toggles(title, detail, on, change, props) {
  const node = h(
    "button.ln",
    { role: "switch", "aria-checked": String(!!on), ...props },
    words(title, detail),
    h("span.r", null, h("span.sw")),
  );
  node.onclick = async () => {
    const next = node.getAttribute("aria-checked") !== "true";
    node.setAttribute("aria-checked", String(next));
    node.disabled = true;
    try {
      await change(next);
    } catch (error) {
      node.setAttribute("aria-checked", String(!next));
      throw error;
    } finally {
      node.disabled = false;
    }
  };
  return node;
}
// One choice at a time. Arrow keys move, as in any radio group.
function choose(group, options, current, change) {
  const pick = async (node, value) => {
    const before = options.find((o) => o.node.ariaChecked === "true");
    mark(value);
    node.focus();
    try {
      await change(value);
    } catch (error) {
      mark(before?.value);
      throw error;
    }
  };
  const mark = (value) => {
    const chosen = options.some((o) => o.value === value);
    for (const [i, o] of options.entries()) {
      o.node.ariaChecked = String(o.value === value);
      o.node.tabIndex = (chosen ? o.value === value : i === 0) ? 0 : -1;
    }
  };
  for (const { node, value } of options) {
    node.setAttribute("role", "radio");
    node.onclick = () => pick(node, value);
  }
  group.setAttribute("role", "radiogroup");
  group.onkeydown = (event) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[
      event.key
    ];
    if (!step) return;
    const list = options.filter((o) => !o.node.disabled);
    const at = list.findIndex((o) => o.node === document.activeElement);
    if (at < 0) return;
    event.preventDefault();
    const next = list[(at + step + list.length) % list.length];
    next.node.click();
  };
  group.append(...options.map((o) => o.node));
  mark(current);
  return group;
}
const choices = (label, list, current, change) =>
  choose(
    h(".mds", { "aria-label": label }),
    list.map(({ value, title, detail, badge, disabled }) => ({
      value,
      node: h(
        "button.md",
        { disabled },
        h("i"),
        h("span", null, title, detail && h("small", null, detail)),
        badge && h("em", null, badge),
      ),
    })),
    current,
    change,
  );
const segments = (label, list, current, change) =>
  choose(
    h("span.seg", { "aria-label": label }),
    list.map(([value, text]) => ({ value, node: h("button", null, text) })),
    current,
    change,
  );

// A reorderable editor for a comma-separated list of model names. The first
// model is the primary one; the rest are fallbacks, tried in this order when
// the primary times out, is rate limited, or errors. Every change reports the
// joined string so callers can save it with the normal connect flow.
let modelListId = 0;
function modelList(value, options, change) {
  const root = h(".mlist");
  let models = (value || "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  const fire = () => change(models.join(","));
  const tiny = (label, disabled, onclick) =>
    h(
      "button",
      {
        type: "button",
        "aria-label": label,
        title: label,
        disabled,
        onclick,
        style:
          "flex:none;width:28px;height:28px;border-radius:8px;border:1px solid var(--color-outline);background:transparent;color:var(--color-text-1);font-size:15px;line-height:1;cursor:pointer",
      },
      label === tr("Move up") ? "↑" : label === tr("Move down") ? "↓" : "×",
    );
  // Persistent nodes: recreated once, kept across row re-renders so an async
  // fill of the candidate list isn't lost.
  const rows = h("div");
  const list = h("datalist");
  list.id = "mlist-" + ++modelListId;
  for (const o of options || []) list.append(h("option", { value: o }));
  const add = h("input.field", {
    placeholder: tr("Add a model name"),
    "aria-label": tr("Add a model name"),
    autocomplete: "off",
    spellcheck: "false",
    list: list.id,
    style: "flex:1;min-width:0",
  });
  const addBtn = btn("sec", tr("Add"), () => {
    const name = add.value.trim();
    if (!name) return;
    if (!models.includes(name)) {
      models.push(name);
      fire();
    }
    add.value = "";
    render();
    add.focus();
  });
  add.onkeydown = (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      addBtn.click();
    }
  };
  addBtn.style.flex = "none";
  addBtn.style.whiteSpace = "nowrap";
  root.append(
    rows,
    h(
      "div",
      { style: "display:flex;gap:8px;margin-top:8px;align-items:center" },
      add,
      addBtn,
    ),
    list,
  );
  const render = () => {
    rows.replaceChildren(
      ...models.map((m, i) =>
        h(
          "div",
          {
            style:
              "display:flex;align-items:center;gap:10px;padding:7px 9px;margin-bottom:6px;border-radius:var(--radius-control);background:var(--color-fill)",
          },
          h(
            "span",
            {
              style:
                "flex:none;min-width:64px;font-size:var(--size-caption);font-weight:700;color:var(--color-primary)",
            },
            i === 0 ? tr("Primary") : tr("Fallback") + " " + i,
          ),
          h("span", { style: "flex:1;min-width:0;overflow-wrap:anywhere" }, m),
          h(
            "span",
            { style: "display:flex;gap:4px" },
            tiny(tr("Move up"), i === 0, () => {
              [models[i - 1], models[i]] = [models[i], models[i - 1]];
              fire();
              render();
            }),
            tiny(tr("Move down"), i === models.length - 1, () => {
              [models[i + 1], models[i]] = [models[i], models[i + 1]];
              fire();
              render();
            }),
            tiny(tr("Remove"), false, () => {
              models.splice(i, 1);
              fire();
              render();
            }),
          ),
        ),
      ),
    );
  };
  render();
  // Expose helpers so callers can fill candidates later or sync external saves.
  root.fillOptions = (names) => {
    list.replaceChildren(...names.map((n) => h("option", { value: n })));
  };
  return root;
}
const tip = (text, kind) => h("p.tip" + (kind ? "." + kind : ""), null, text);
const safe = (text, warn) =>
  h(".safe" + (warn ? ".warn" : ""), null, draw("lock"), h("span", null, text));
const caps = (keys, kind) =>
  h(
    ".caps" + (kind ? "." + kind : ""),
    null,
    ...keys.map((k) => h("b", null, k)),
  );
// Errors cross from the main process with a technical prefix.
const reason = (error) =>
  error.message.replace(/^Error invoking remote method '[^']+': Error: /, "");
