const $ = (s) => document.querySelector(s),
  esc = (x) =>
    String(x ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
const photos = ["bacon", "classic", "veggie", "fries", "soda", "shake"],
  pic = (x) =>
    x.startsWith("data:image/")
      ? x
      : "../frontend/src/assets/photos/" + x + ".jpg";
const modes = ["A  Guided", "B  Action cards", "C  Catalog"],
  tabs = [
    "Active orders",
    "Past sales",
    "Menu",
    "Menu Setup",
    "Inventory",
    "Reports",
  ],
  steps = ["Details", "Options", "Recipe", "Extras", "Review"],
  tasks = [
    "New menu item",
    "New ingredient",
    "Remove content",
    "Drafts & archive",
  ];
const notes = [
  "Keep steps in one working draft. Save checkpoints privately by item ID, then validate all configurations together before publishing. Moving Back or Next needs no catalog write.",
  "Load only the selected task. The item editor submits one complete product. The shorter ingredient form saves its definition, opening restock and optional recipe links together. Preview calculations stay in the browser.",
  "Read a searchable summary of names and states. Fetch details and dependencies only for the selected record. Check its revision before saving, then refresh the affected list row, inventory and menu views.",
];
const variant = () => ({
  size: "",
  type: "",
  price: "8.49",
  seconds: 180,
  cal: "",
  recipe: { bun: 1, beef: 1, bacon: 2 },
});
const product = () => ({
  name: "",
  desc: "",
  photo: "bacon",
  cats: { Burgers: 1 },
  main: "Burgers",
  pos: 1,
  vs: [variant()],
  def: 0,
  rules: {},
  state: "Draft",
});
const ingredient = () => ({
  name: "",
  unit: "serving",
  buy: "bottle",
  factor: 40,
  stock: 0,
  allergy: "",
  links: {},
  state: "Active",
});
function seed() {
  let ing = {},
    items = {};
  for (let [id, name, unit] of [
    ["bun", "Sesame bun", "bun"],
    ["beef", "Beef patty", "patty"],
    ["bacon", "Bacon strip", "strip"],
    ["cheese", "American cheese", "slice"],
    ["veg", "Veggie patty", "patty"],
    ["pot", "Fries portion", "portion"],
    ["cola", "Soda", "cup"],
    ["milk", "Shake mix", "scoop"],
  ])
    ing[id] = {
      ...ingredient(),
      name,
      unit,
      buy: unit,
      factor: 1,
      balance: 60,
      allergy: id === "cheese" ? "Milk" : "",
    };
  [
    "Classic Cheeseburger",
    "Bacon Burger",
    "Veggie Burger",
    "French Fries",
    "Soda",
    "Vanilla Milkshake",
    "BBQ Bacon Burger",
    "Smoky Double",
  ].forEach((name, i) => {
    let main =
      ["Burgers", "Burgers", "Burgers", "Fries", "Drinks", "Milkshakes"][i] ||
      "Burgers";
    items["p" + i] = {
      ...product(),
      name,
      main,
      cats: { [main]: i + 1 },
      pos: i + 1,
      photo:
        ["classic", "bacon", "veggie", "fries", "soda", "shake"][i] || "bacon",
      state: i === 6 ? "Draft" : i === 7 ? "Archived" : "Active",
      vs: [
        {
          ...variant(),
          price: [6.49, 7.99, 7.49, 3, 2, 5][i] || 8.49,
          recipe:
            [
              { bun: 1, beef: 1, cheese: 1 },
              null,
              { bun: 1, veg: 1 },
              { pot: 1 },
              { cola: 1 },
              { milk: 2 },
            ][i] || variant().recipe,
        },
      ],
    };
  });
  return { items, ing, log: [], orders: ["Preparing", "Ready"] };
}
let mode = 0,
  db,
  tab = 3,
  t = 0,
  p,
  g,
  v = 0,
  k = 0,
  sel = "",
  inline = false,
  q = "",
  filter = "All",
  msg = "",
  cat = "All";
const key = () => "burger-lab-demo-" + mode,
  save = () => localStorage.setItem(key(), JSON.stringify(db)),
  entries = Object.entries,
  active = (o) => entries(o).filter(([, x]) => x.state === "Active"),
  money = (x) => "$" + Number(x).toFixed(2),
  label = (x) => [x.size, x.type].filter(Boolean).join(" / ") || "Standard",
  cats = ["Burgers", "Fries", "Drinks", "Milkshakes"];
function start(n) {
  mode = n;
  db = JSON.parse(localStorage.getItem(key()) || "null") || seed();
  tab = 3;
  t = n === 1 ? -1 : 0;
  p = product();
  g = ingredient();
  v = k = 0;
  inline = false;
  sel = q = msg = "";
  filter = "All";
  render();
}
const b = (a, s, c = "") =>
    '<button data-act="' + esc(a) + '" class="' + c + '">' + s + "</button>",
  on = (x) => (x ? "on" : ""),
  f = (s, path, x, type = "text") =>
    "<label>" +
    s +
    '<input type="' +
    type +
    '" data-path="' +
    path +
    '" value="' +
    esc(x) +
    '"></label>',
  num = (s, path, x) => f(s, path, x, "number"),
  opt = (path, val, options) =>
    '<select aria-label="' +
    esc(path) +
    '" data-path="' +
    path +
    '">' +
    options
      .map(
        ([id, s]) =>
          '<option value="' +
          esc(id) +
          '" ' +
          (String(val) === String(id) ? "selected" : "") +
          ">" +
          esc(s) +
          "</option>",
      )
      .join("") +
    "</select>",
  choices = (a) => a.map((x) => [x, x]),
  check = (s, path, x) =>
    '<label class="row"><input type="checkbox" data-path="' +
    path +
    '" ' +
    (x ? "checked" : "") +
    ">" +
    esc(s) +
    "</label>",
  grid = (s) => '<div class="grid">' + s + "</div>",
  row = (s) => '<div class="row">' + s + "</div>",
  line = (a, c) =>
    '<div class="row line"><div class="grow">' + a + "</div>" + c + "</div>",
  img = (x, c = "photo") =>
    '<img class="' + c + '" alt="" src="' + esc(pic(x.photo)) + '">',
  split = (a, c) =>
    '<div class="split"><article>' +
    a +
    '</article><article class="preview">' +
    c +
    "</article></div>",
  badge = (s) => '<span class="badge">' + esc(s) + "</span>",
  id = () => crypto.randomUUID();
function errors() {
  let e = [];
  if (Object.keys(p.rules).some((i) => db.ing[i]?.state !== "Active"))
    e.push("Restore archived ingredients before publishing.");
  if (
    !p.name.trim() ||
    !p.cats[p.main] ||
    ![p.pos, ...Object.values(p.cats)].every(whole)
  )
    e.push("Enter a name, primary category and positive positions.");
  if (
    new Set(p.vs.map((x) => label(x).trim().toLowerCase())).size !== p.vs.length
  )
    e.push("Give each combination a unique size or variation.");
  for (let x of p.vs) {
    if (
      x.price === "" ||
      +x.price < 0 ||
      !whole(x.seconds) ||
      (x.cal !== "" && !whole(x.cal))
    )
      e.push(label(x) + " needs a price and valid timing or calories.");
    if (
      !Object.keys(x.recipe).length ||
      entries(x.recipe).some(
        ([i, n]) => !whole(n) || db.ing[i]?.state !== "Active",
      )
    )
      e.push(label(x) + " needs a valid recipe.");
    for (let [i, r] of entries(p.rules))
      if (
        +r.max < +(x.recipe[i] || 0) ||
        !whole(r.max) ||
        +r.price < 0 ||
        +r.time < 0
      )
        e.push("Check shared limits and charges.");
  }
  return [...new Set(e)];
}
function whole(x) {
  return Number.isInteger(+x) && +x > 0;
}
function preview() {
  if (t === 1)
    return (
      '<div class="eyebrow">Inventory preview</div><h2>' +
      esc(g.name || "New ingredient") +
      "</h2>" +
      line("Opening balance", badge(+g.stock * +g.factor + " " + g.unit)) +
      "<p>Each " +
      esc(g.buy) +
      " supplies " +
      esc(g.factor) +
      " " +
      esc(g.unit) +
      " units.</p><h3>Example order</h3>" +
      line("Standard serving", "1 " + esc(g.unit)) +
      line("One extra", "2 " + esc(g.unit)) +
      line("Removed", "0") +
      "<p>Actual deductions depend on each recipe and allowed changes. Restocking later happens in Inventory.</p>"
    );
  let x = p.vs[v],
    short = entries(x.recipe).filter(([i, n]) => db.ing[i]?.balance < n);
  return (
    '<div class="eyebrow">Customer preview</div>' +
    img(p) +
    "<h2>" +
    esc(p.name || "Your menu item") +
    "</h2><p>" +
    esc(p.desc) +
    "</p>" +
    row(
      badge(label(x)) + '<strong class="price">' + money(x.price) + "</strong>",
    ) +
    "<hr><small>STAFF ONLY</small>" +
    line(esc(p.main), "Position " + esc(p.cats[p.main])) +
    line("Prep time", esc(x.seconds) + " sec") +
    "<p>" +
    entries(x.recipe)
      .map(([i, n]) => esc(n + " × " + db.ing[i]?.name))
      .join(", ") +
    "</p><p>Recorded allergens · " +
    esc(
      [
        ...new Set(
          Object.keys(x.recipe)
            .map((i) => db.ing[i]?.allergy)
            .filter(Boolean),
        ),
      ].join(", ") || "No entries",
    ) +
    "</p>" +
    (short.length
      ? badge("Short stock · " + short.map(([i]) => db.ing[i].name).join(", "))
      : "")
  );
}
const picker = () =>
  row(p.vs.map((x, i) => b("v:" + i, esc(label(x)), on(v === i))).join(""));
function editor() {
  let x = p.vs[v],
    z = "p.vs." + v + ".",
    a = "";
  if (k === 0)
    a =
      "<h2>Where should this item appear?</h2>" +
      f("Menu item name *", "p.name", p.name) +
      f("Customer description", "p.desc", p.desc) +
      grid(
        "<label>Primary category" +
          opt("p.main", p.main, choices(cats)) +
          "</label>" +
          num("Position in All", "p.pos", p.pos),
      ) +
      "<small>Choose additional sections and set placement within each. Positions start at 1.</small>" +
      cats
        .map((c) =>
          line(
            check(c, "membership." + c, p.cats[c]),
            p.cats[c] ? num("Position", "p.cats." + c, p.cats[c]) : "",
          ),
        )
        .join("") +
      "<h3>Menu photo</h3>" +
      row(
        photos
          .map((h) =>
            b(
              "photo:" + h,
              '<img class="thumb" alt="' + h + '" src="' + pic(h) + '">',
              on(h === p.photo),
            ),
          )
          .join(""),
      ) +
      '<label>Or choose a local photo<input type="file" accept="image/*" id="upload"></label>';
  if (k === 1)
    a =
      "<h2>Sizes and variations</h2><p>Build only the combinations you sell. Leave both labels blank for a single standard item.</p>" +
      picker() +
      grid(
        f("Size", "" + z + "size", x.size) +
          f("Variation", z + "type", x.type) +
          num("Price ($)", z + "price", x.price) +
          num("Prep seconds", z + "seconds", x.seconds) +
          num("Calories (optional)", z + "cal", x.cal),
      ) +
      row(
        b("default", p.def === v ? "✓ Default" : "Make default") +
          b("variant", "＋ Copy as new option") +
          (p.vs.length > 1 ? b("drop", "Remove option", "danger") : ""),
      );
  if (k === 2)
    a =
      "<h2>What goes into one serving?</h2>" +
      picker() +
      entries(x.recipe)
        .map(([i, n]) =>
          line(
            "<b>" +
              esc(db.ing[i]?.name) +
              "</b><small>" +
              esc(db.ing[i]?.allergy) +
              "</small>",
            num(esc(db.ing[i]?.unit), z + "recipe." + i, n) +
              b("del:" + i, "Remove"),
          ),
        )
        .join("") +
      "<label>Add an ingredient" +
      opt("add", "", [
        ["", "Choose ingredient"],
        ...active(db.ing)
          .filter(([i]) => !(i in x.recipe))
          .map(([i, h]) => [i, h.name]),
      ]) +
      "</label>" +
      row(
        b("inline", "＋ Create new ingredient") +
          (v ? b("copy", "Copy first recipe") : ""),
      );
  if (k === 3)
    a =
      "<h2>Customer customizations</h2><p>These rules apply across every size and variation. Quantities in each recipe remain independent.</p>" +
      active(db.ing)
        .map(([i, h]) => {
          let r = p.rules[i],
            s = "p.rules." + i + ".";
          return (
            line(
              esc(h.name),
              b("rule:" + i, r ? "Remove rule" : "Allow changes"),
            ) +
            (r
              ? grid(
                  check("Allow extras", s + "add", r.add) +
                    check("Allow removal", s + "remove", r.remove) +
                    num("Maximum total", s + "max", r.max) +
                    num("Extra price ($)", s + "price", r.price) +
                    num("Extra seconds", s + "time", r.time),
                )
              : "")
          );
        })
        .join("");
  if (k === 4)
    a =
      "<h2>Review before publishing</h2>" +
      p.vs
        .map((h, i) =>
          line(
            b("v:" + i, esc(label(h)), on(i === v)) +
              (i === p.def ? " Default" : "") +
              "<small>" +
              entries(h.recipe)
                .map(([j, n]) => esc(n + " × " + db.ing[j]?.name))
                .join(", ") +
              "</small>",
            money(h.price),
          ),
        )
        .join("") +
      "<p>Shared changes · " +
      esc(
        Object.keys(p.rules)
          .map((i) => db.ing[i].name)
          .join(", ") || "None",
      ) +
      '</p><div class="hint">' +
      esc(
        errors().join(" ") ||
          "Ready to publish in this simulation. Stock shortages still affect availability.",
      ) +
      "</div>";
  return (
    '<div class="row steps">' +
    steps.map((s, i) => b("step:" + i, i + 1 + " " + s, on(k === i))).join("") +
    "</div>" +
    a +
    "<footer>" +
    b("draft", "Save draft") +
    row(
      (k ? b("back", "Back") : "") +
        b(
          k === 4 ? "publish" : "next",
          k === 4 ? "Publish item" : "Continue →",
          "primary",
        ),
    ) +
    "</footer>"
  );
}
function ingredientForm() {
  return (
    "<h2>Define an ingredient</h2>" +
    f("Ingredient name *", "g.name", g.name) +
    grid(
      f("Purchased by", "g.buy", g.buy) +
        f("Recipe unit", "g.unit", g.unit) +
        num("Units per purchase", "g.factor", g.factor) +
        num("Opening stock in purchases", "g.stock", g.stock),
    ) +
    f("Allergens, if applicable", "g.allergy", g.allergy) +
    '<details id="links"><summary>Assign to existing recipes (optional)</summary><p>Enter units per serving. Leave unused recipes blank. Saving updates the selected recipes immediately in this demo.</p>' +
    active(db.items)
      .flatMap(([i, h]) =>
        h.vs.map((x, j) =>
          num(
            esc(h.name + " / " + label(x)),
            "g.links." + i + "_" + j,
            g.links[i + "_" + j] ?? "",
          ),
        ),
      )
      .join("") +
    "</details><footer>" +
    b("cancel", "Cancel") +
    b(
      "ingredient",
      inline ? "Save and return to recipe" : "Save ingredient",
      "primary",
    ) +
    "</footer>"
  );
}
const records = () => [...entries(db.items), ...entries(db.ing)],
  refs = (i) =>
    entries(db.items).filter(
      ([, h]) => h.vs.some((x) => i in x.recipe) || i in h.rules,
    );
function library(all) {
  return (
    '<article class="list">' +
    f("Search catalog", "q", q) +
    opt("filter", filter, choices(["All", "Active", "Draft", "Archived"])) +
    records()
      .filter(
        ([, h]) =>
          (all || (t === 2 ? h.state === "Active" : h.state !== "Active")) &&
          (filter === "All" || filter === h.state) &&
          h.name.toLowerCase().includes(q.toLowerCase()),
      )
      .map(([i, h]) =>
        b(
          "select:" + i,
          esc(h.name) +
            "<small>" +
            (h.vs ? "Menu item" : "Ingredient") +
            " · " +
            h.state +
            "</small>",
          on(sel === i),
        ),
      )
      .join("") +
    "</article>"
  );
}
function detail() {
  let h = db.items[sel] || db.ing[sel];
  if (!h)
    return "<article><h2>Select a record</h2><p>Review its dependencies and next action here.</p></article>";
  let uses = refs(sel),
    blocked = !h.vs && uses.some(([, x]) => x.state !== "Archived");
  return (
    "<article>" +
    badge(h.state) +
    "<h2>" +
    esc(h.name) +
    "</h2>" +
    (h.vs
      ? img(h) +
        h.vs
          .map((x) =>
            line(
              esc(label(x)) +
                "<small>" +
                Object.keys(x.recipe)
                  .map((i) => esc(db.ing[i].name))
                  .join(", ") +
                "</small>",
              money(x.price),
            ),
          )
          .join("")
      : line("On hand", esc(h.balance + " " + h.unit)) +
        "<p>Used by " +
        esc(uses.map(([, x]) => x.name).join(", ") || "no recipes") +
        "</p>") +
    "<p>Archiving preserves past orders and stock history. Restored products return to drafts for review.</p>" +
    row(
      h.state === "Archived"
        ? b("restore", "Restore", "primary")
        : (h.state === "Draft" ? b("resume", "Resume draft", "primary") : "") +
            (blocked
              ? badge("Remove recipe and customization links first")
              : b("archive", "Archive", "danger")) +
            (h.vs && h.state === "Active" ? b("edit", "Open in Menu") : ""),
    ) +
    "</article>"
  );
}
function setup() {
  let body =
    t === 0
      ? split(editor(), preview())
      : t === 1
        ? split(ingredientForm(), preview())
        : detail();
  if (mode === 0)
    return (
      "<article><label>What would you like to do?" +
      opt(
        "task",
        t,
        tasks.map((s, i) => [i, s]),
      ) +
      "</label></article>" +
      (t >= 2
        ? '<div class="catalog">' + library(false) + body + "</div>"
        : body)
    );
  if (mode === 1 && t === -1)
    return (
      "<h2>What would you like to do?</h2>" +
      grid(
        tasks
          .map((s, i) =>
            b(
              "task:" + i,
              "<span>" +
                ["＋", "◇", "−", "↺"][i] +
                "</span><b>" +
                s +
                "</b><p>" +
                [
                  "Set up placement, options, pricing and recipes.",
                  "Define units, allergens and opening stock.",
                  "Check dependencies before retiring an item.",
                  "Finish a draft or restore archived content.",
                ][i] +
                "</p>",
              "tile",
            ),
          )
          .join(""),
      ) +
      (db.items.p6.state === "Draft"
        ? line("Try a sample draft", b("sample", "Continue BBQ Bacon Burger →"))
        : "")
    );
  if (mode === 1)
    return (
      row(b("task:-1", "← All actions") + "<h2>" + tasks[t] + "</h2>") +
      (t >= 2
        ? '<div class="catalog">' + library(false) + body + "</div>"
        : body)
    );
  return (
    row(
      b("task:0", "＋ Menu item", on(t === 0)) +
        b("task:1", "＋ Ingredient", on(t === 1)),
    ) +
    '<div class="catalog">' +
    library(true) +
    body +
    "</div>"
  );
}
function other() {
  if (tab === 2) {
    let h = db.items[sel];
    if (h && h.state === "Active")
      return (
        "<article>" +
        b("clear", "← Menu") +
        "<h2>" +
        esc(h.name) +
        "</h2>" +
        h.vs
          .map(
            (x, j) =>
              "<h3>" +
              esc(label(x)) +
              "</h3>" +
              num("Price", "db.items." + sel + ".vs." + j + ".price", x.price) +
              entries(x.recipe)
                .map(([i, n]) =>
                  line(
                    esc(db.ing[i].name) + " × " + n,
                    b("unlink:" + j + ":" + i, "Remove from recipe"),
                  ),
                )
                .join(""),
          )
          .join("") +
        Object.keys(h.rules)
          .map((i) =>
            line(esc(db.ing[i].name), b("unrule:" + i, "Remove shared rule")),
          )
          .join("") +
        b("apply", "Save price changes", "primary") +
        "</article>"
      );
    return (
      row(
        ["All", ...cats].map((c) => b("cat:" + c, c, on(cat === c))).join(""),
      ) +
      grid(
        active(db.items)
          .filter(([, x]) => cat === "All" || x.cats[cat])
          .sort(([, a], [, b]) =>
            cat === "All" ? a.pos - b.pos : a.cats[cat] - b.cats[cat],
          )
          .map(([i, h]) =>
            b(
              "open:" + i,
              img(h) +
                "<h2>" +
                esc(h.name) +
                "</h2>" +
                money(h.vs[h.def].price),
              "tile",
            ),
          )
          .join(""),
      )
    );
  }
  if (tab === 4)
    return (
      "<article>" +
      active(db.ing)
        .map(([i, h]) =>
          line(
            esc(h.name) +
              "<small>" +
              esc(h.balance + " " + h.unit) +
              "</small>",
            b("stock:" + i, "Restock 1 " + esc(h.buy)),
          ),
        )
        .join("") +
      "</article><article><h2>Movement history</h2>" +
      esc(db.log.join(" · ") || "No practice adjustments") +
      "</article>"
    );
  if (tab === 0)
    return (
      "<article>" +
      db.orders
        .map((s, i) =>
          line(
            "#" +
              (104 + i) +
              " · " +
              ["Classic Cheeseburger", "French Fries"][i],
            badge(s) +
              (s === "Collected"
                ? ""
                : b(
                    "order:" + i,
                    s === "Ready" ? "Mark collected" : "Mark ready",
                  )),
          ),
        )
        .join("") +
      "</article>"
    );
  return (
    "<article><h2>" +
    tabs[tab] +
    " · Sample shift</h2>" +
    line(
      tab === 1 ? "Order #102 · Bacon Burger" : "Active menu items",
      tab === 1 ? "$7.99" : active(db.items).length,
    ) +
    line(
      tab === 1 ? "Order #103 · French Fries" : "Tracked ingredients",
      tab === 1 ? "$3.00" : active(db.ing).length,
    ) +
    "</article>"
  );
}
function render() {
  $("nav").innerHTML = tabs
    .map(
      (s, i) =>
        '<a href="#' +
        ["A", "B", "C"][mode] +
        "/" +
        i +
        '" ' +
        (tab === i ? 'aria-current="page"' : "") +
        ">" +
        s +
        "</a>",
    )
    .join("");
  $("header").innerHTML =
    '<div><div class="eyebrow">Local demo / sample data</div><h1>' +
    tabs[tab] +
    "</h1></div>" +
    row(
      modes.map((s, i) => b("mode:" + i, s, on(mode === i))).join("") +
        b("reset", "Reset"),
    );
  $("#notice").textContent = msg;
  $("#work").innerHTML =
    (tab === 3 ? setup() : other()) +
    "<details><summary>How this would work on the backend · " +
    modes[mode] +
    "</summary><p>" +
    notes[mode] +
    "</p><p>All three use the same schema. MENU_ITEM owns placement and category links. Each sellable size and variation has one MENU_ITEM_VARIANT with price, timing and RECIPE_INGREDIENT quantities. Customization rules are shared by product. Add Draft and Archived handling alongside Active and Inactive, preserving historical IDs.</p><p>A manager-only transaction would validate IDs, quantities and permissions, save ingredient conversions and record opening stock once in INVENTORY_MOVEMENT alongside INVENTORY. Publishing refreshes the catalog. Checkout deducts actual customized usage. Archive checks references and never erases sales. No live calls occur here.</p></details><small>Practice data stays in this browser, separately for A, B and C. Save drafts before switching layouts. Other staff tabs are simplified simulations.</small>";
}
function route() {
  let [m, n] = location.hash.slice(1).split("/"),
    i = Math.max(0, ["A", "B", "C"].indexOf(m));
  if (!db || i !== mode) start(i);
  tab = tabs[n] ? +n : 3;
  sel = tab === 2 && n === "2" ? sel : "";
  msg = "";
  render();
}
window.onhashchange = route;
document.oninput = (e) => {
  let el = e.target,
    path = el.dataset.path;
  if (!path) return;
  let value = el.type === "checkbox" ? el.checked : el.value;
  if (path === "q") {
    q = value;
    $(".list").innerHTML = library(mode === 2).replace(
      /^<article[^>]*>|<\/article>$/g,
      "",
    );
    let a = $("[data-path=q]");
    a.focus();
    a.setSelectionRange(q.length, q.length);
    return;
  }
  if (path === "filter") {
    filter = value;
    render();
    return;
  }
  if (path === "task") {
    act("task:" + value);
    return;
  }
  if (path === "add") {
    if (value) p.vs[v].recipe[value] = 1;
    render();
    return;
  }
  if (path.startsWith("membership.")) {
    let c = path.split(".")[1];
    if (value) p.cats[c] = 1;
    else if (c !== p.main) delete p.cats[c];
    render();
    return;
  }
  let keys = path.split("."),
    last = keys.pop(),
    obj = keys.reduce((o, i) => o[i], { p, g, db });
  obj[last] = value;
  if (path === "p.main") {
    p.cats[value] ??= 1;
    render();
    return;
  }
  if ($(".preview")) $(".preview").innerHTML = preview();
};
document.onchange = (e) => {
  if (e.target.id === "upload" && e.target.files[0]) {
    let reader = new FileReader();
    reader.onload = () => {
      p.photo = reader.result;
      render();
    };
    reader.readAsDataURL(e.target.files[0]);
  }
};
document.onclick = (e) => {
  let a = e.target.closest("button")?.dataset.act;
  if (a) act(a);
};
function act(action) {
  let [a, i, j] = action.split(":"),
    h = db.items[sel] || db.ing[sel];
  msg = "";
  switch (a) {
    case "mode":
      location.hash = "ABC"[i] + "/3";
      return;
    case "reset":
      if (confirm("Reset this layout and its saved practice records?")) {
        localStorage.removeItem(key());
        start(mode);
      }
      return;
    case "task":
      t = +i;
      sel = q = "";
      filter = "All";
      inline = false;
      break;
    case "sample":
      sel = "p6";
      if (db.items.p6.state !== "Draft") {
        t = 3;
        break;
      }
      return act("resume");
    case "resume":
      p = { ...structuredClone(h), id: sel };
      v = k = 0;
      t = 0;
      inline = false;
      break;
    case "step":
      k = +i;
      break;
    case "next":
      k++;
      break;
    case "back":
      k--;
      break;
    case "v":
      v = +i;
      break;
    case "photo":
      p.photo = i;
      break;
    case "variant":
      p.vs.push(structuredClone(p.vs[v]));
      v = p.vs.length - 1;
      break;
    case "default":
      p.def = v;
      break;
    case "drop":
      p.vs.splice(v, 1);
      p.def = v = 0;
      break;
    case "copy":
      p.vs[v].recipe = { ...p.vs[0].recipe };
      break;
    case "del":
      delete p.vs[v].recipe[i];
      break;
    case "rule":
      if (p.rules[i]) delete p.rules[i];
      else
        p.rules[i] = { add: true, remove: true, max: 4, price: 0.5, time: 5 };
      break;
    case "inline":
      inline = true;
      t = 1;
      g = ingredient();
      break;
    case "cancel":
      t = inline ? 0 : mode === 1 ? -1 : 0;
      inline = false;
      g = ingredient();
      break;
    case "ingredient": {
      if (
        !g.name.trim() ||
        !g.unit.trim() ||
        !g.buy.trim() ||
        !(+g.factor > 0) ||
        +g.stock < 0 ||
        Object.values(g.links).some((n) => n !== "" && !whole(n))
      ) {
        msg = "Check name, units, conversion, stock and recipe quantities.";
        break;
      }
      let dup = entries(db.ing).find(
          ([, x]) =>
            x.name.trim().toLowerCase() === g.name.trim().toLowerCase(),
        ),
        u = dup?.[0] || id();
      if (dup) {
        if (dup[1].state !== "Active") {
          msg = "Restore this ingredient from the archive first.";
          break;
        }
        if (!confirm("Use existing ingredient and keep its units and balance?"))
          return;
      } else {
        let balance = +g.factor * +g.stock;
        db.ing[u] = { ...g, balance };
        if (balance) db.log.unshift(g.name + " +" + balance + " " + g.unit);
      }
      for (let [key, n] of entries(g.links))
        if (+n) {
          let [r, s] = key.split("_");
          db.items[r].vs[s].recipe[u] = +n;
        }
      msg = g.name + " saved in this layout.";
      if (inline) {
        p.vs[v].recipe[u] = 1;
        t = 0;
        inline = false;
      }
      g = ingredient();
      break;
    }
    case "draft":
    case "publish": {
      if (!p.name.trim()) {
        msg = "Enter an item name first.";
        break;
      }
      if (a === "publish" && errors().length) {
        msg = errors().join(" ");
        break;
      }
      p.id ??= id();
      p.state = a === "draft" ? "Draft" : "Active";
      if (a === "publish")
        for (let [, other] of active(db.items)) {
          if (+other.pos >= +p.pos) other.pos++;
          for (let c in p.cats)
            if (+other.cats[c] >= +p.cats[c]) other.cats[c]++;
        }
      db.items[p.id] = structuredClone(p);
      sel = p.id;
      t = 3;
      filter = "All";
      q = "";
      msg =
        p.name +
        (a === "draft"
          ? " saved as a draft."
          : " published to the practice Menu.");
      p = product();
      v = k = 0;
      break;
    }
    case "select":
      inline = false;
      sel = i;
      t =
        db.items[i]?.state === "Active" || db.ing[i]?.state === "Active"
          ? 2
          : 3;
      break;
    case "archive":
      if (confirm("Archive " + h.name + "? History will be preserved.")) {
        h.state = "Archived";
        if (p.id === sel) {
          p = product();
          v = k = 0;
        }
        t = 3;
        msg = "Archived.";
      }
      break;
    case "restore":
      h.state = h.vs ? "Draft" : "Active";
      t = h.vs ? 3 : 2;
      msg = "Restored to " + h.state;
      break;
    case "edit":
      location.hash = "ABC"[mode] + "/2";
      return;
    case "open":
      sel = i;
      break;
    case "clear":
      sel = "";
      break;
    case "cat":
      cat = i;
      break;
    case "unlink":
      if (Object.keys(h.vs[i].recipe).length < 2)
        msg = "Keep at least one ingredient.";
      else delete h.vs[i].recipe[j];
      break;
    case "unrule":
      delete h.rules[i];
      break;
    case "apply":
      msg = "Practice prices saved.";
      break;
    case "stock":
      db.ing[i].balance += +db.ing[i].factor;
      db.log.unshift(db.ing[i].name + " +" + db.ing[i].factor);
      break;
    case "order":
      db.orders[i] = db.orders[i] === "Ready" ? "Collected" : "Ready";
      break;
  }
  try {
    save();
  } catch {
    msg = "Browser storage full or unavailable. Try a smaller photo.";
  }
  render();
  window.scrollTo(0, 0);
}
route();
