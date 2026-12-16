import { documentOf } from "./fixtures.ts";
import type { Fixture } from "./fixtures.ts";

const CELL = "padding:6px 8px;border-bottom:1px solid #ddd;white-space:nowrap";
const DOT =
  '<span data-slot="hue-dot" aria-hidden="true" style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#7c3aed;margin-inline-end:6px"></span>';
const AVATAR =
  '<span data-slot="avatar" aria-hidden="true" style="display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:6px;background:#ede9fe;font-size:10px;margin-inline-end:6px">{}</span>';

function grid(
  heads: readonly string[],
  rows: readonly (readonly string[])[],
  cols?: readonly string[],
): string {
  const head = heads
    .map(
      (label, index) =>
        `<th data-col="${cols?.[index] ?? `c${String(index)}`}" style="${CELL};text-align:start">${label}</th>`,
    )
    .join("");
  const body = rows
    .map(
      (cells) =>
        `<tr data-slot="row">${cells.map((cell, index) => `<td data-col="${cols?.[index] ?? `c${String(index)}`}" style="${CELL}">${cell}</td>`).join("")}</tr>`,
    )
    .join("");
  return `<table role="grid" style="width:100%;border-collapse:collapse"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

function page(content: string): string {
  return documentOf(
    `<main data-slot="sidebar-inset" style="display:block;width:1100px;padding:16px">${content}</main>`,
  );
}

function marked(mark: string, title: string): string {
  return `<span style="display:inline-flex;align-items:center">${mark}<span>${title}</span></span>`;
}

function monogram(title: string): string {
  return marked(AVATAR.replace("{}", title.charAt(0)), title);
}

const TRIPS = [
  "Copenhagen in January",
  "Weekend in Amsterdam",
  "Madrid in March",
  "Rome in June",
  "Lisbon and Porto",
];
const AIRLINES = ["Ryanair", "Wizz Air", "Jet2"];
const ACCOUNTS = Array.from({ length: 10 }, (_, index) => `user${String(index)}@example.test`);
const LONG_REPLY =
  "Here is a weekend plan for Amsterdam from Brussels: the train leaves at 08:15 and takes under two hours.";

function tile(kind: string, label: string, value: string, scope = ""): string {
  return `<div data-slot="metrics-tile" data-kind="${kind}" style="padding:8px 12px"><span><span style="display:flex;gap:6px"><span>${label}</span>${scope}</span><span><data value="${value}"><span>${value}</span></data></span></span></div>`;
}

const PICTURES = ["#888", "#aaa"].map(
  (fill) =>
    `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='8' height='8'><rect width='8' height='8' fill='${encodeURIComponent(fill)}'/></svg>`,
);

const PAGE_CHIP = '<span data-slot="tooltip-trigger">This page</span>';

function band(...tiles: readonly string[]): string {
  return `<div role="region" data-slot="metrics-band" aria-label="Metrics" style="display:flex;gap:12px">${tiles.join("")}</div>`;
}

const SCRAPERS = grid(
  ["Name", "State"],
  AIRLINES.map((name) => [marked(DOT, name), "Switched off"]),
);

function sidebar(groups: readonly number[]): string {
  const items = (count: number, group: number) =>
    Array.from(
      { length: count },
      (_, index) =>
        `<li><a href="/r${String(group)}-${String(index)}">Section ${String(index + 1)}</a></li>`,
    ).join("");
  const sections = groups
    .map(
      (count, group) =>
        `<div data-slot="nav-section"><button type="button" data-slot="nav-group">Group ${String(group + 1)}</button><ul>${items(count, group)}</ul></div>`,
    )
    .join("");
  return documentOf(
    `<div data-slot="sidebar" data-state="expanded" style="width:240px"><nav><ul><li><a href="/">Overview</a></li></ul>${sections}</nav></div><main style="display:block">Home</main>`,
  );
}

function thread(rows: readonly (readonly [string, string])[], asThread: boolean): string {
  const body = asThread
    ? `<ol data-slot="related-thread">${rows.map(([who, text]) => `<li data-speaker="${who}"><p>${text}</p></li>`).join("")}</ol>`
    : grid(
        ["Role", "Text", "Created at"],
        rows.map(([who, text]) => [
          who,
          `<span style="display:block;max-width:420px;overflow:hidden;text-overflow:ellipsis">${text}</span>`,
          "Dec 6, 7:09 PM",
        ]),
      );
  return page(
    `<h1>Weekend in Amsterdam</h1><section data-slot="related-list"><header><h2>Messages</h2></header>${body}</section>`,
  );
}

const CONVERSATION: readonly (readonly [string, string])[] = [
  ["User", "Amsterdam weekend from Brussels"],
  ["Assistant", LONG_REPLY],
  ["User", "Cheaper hotel please"],
  ["Assistant", LONG_REPLY],
];

const PERSON_MARK =
  '<span data-slot="avatar" data-shape="person" aria-hidden="true" style="display:inline-flex;width:16px;height:16px;border-radius:50%;background:#ede9fe;margin-inline-end:6px"></span>';

function readings(): string {
  return `<section data-slot="related-list"><header><h2>Chat readings</h2></header>${grid(
    ["Admin", "Created at"],
    Array.from({ length: 4 }, (_, index) => [
      marked(PERSON_MARK, "admin"),
      `<time datetime="2026-12-0${String(index + 1)}T02:36:00Z">Dec ${String(index + 1)}, 2:36 AM</time>`,
    ]),
  )}</section>`;
}

function messages(): string {
  return `<section data-slot="related-thread"><header><h2>Messages</h2></header><ol>${CONVERSATION.map(([who, text]) => `<li data-speaker="${who}"><p>${text}</p></li>`).join("")}</ol></section>`;
}

function chip(hue: string, text: string): string {
  return `<span data-slot="tag" style="display:inline-flex;align-items:center;gap:6px;padding:0 6px;background:#eee;border-radius:4px"><span data-slot="hue-dot" data-hue="${hue}" aria-hidden="true" style="width:6px;height:6px;border-radius:50%;background:#888"></span><span>${text}</span></span>`;
}

function fact(label: string, value: string): string {
  return `<span data-slot="status-fact" style="display:inline-flex;gap:6px;margin-inline-end:16px"><span>${label}</span><span>${value}</span></span>`;
}

function provider(unit: string): string {
  return page(
    `<div data-slot="status-row" style="display:flex;align-items:center;gap:12px"><span>Open-Meteo</span>${fact("State", chip("green", "On"))}${fact("Unit", unit)}${fact("Counted in", chip("teal", "Database"))}</div>`,
  );
}

function checkTile(parts: readonly string[]): string {
  const line = parts
    .map((part, index) => (index === 0 ? part : `<span aria-hidden="true">·</span>${part}`))
    .join("");
  return `<li data-slot="status-tile" style="display:flex;flex-direction:column;gap:4px;padding:12px;border:1px solid #ddd"><span style="display:flex;flex-wrap:wrap;align-items:center;column-gap:6px">${line}</span><span>3</span></li>`;
}

function checkTiles(last: readonly string[]): string {
  return page(
    `<ul style="display:flex;gap:8px;list-style:none;margin:0;padding:0">${checkTile(["<span>Open</span>", "<span>Foursquare</span>"])}${checkTile(last)}</ul>`,
  );
}

export const MEANING_FIXTURES: readonly Fixture[] = [
  {
    rule: "route.not-found",
    when: "a related row opens an address with no page",
    defects: [],
    bad: page(
      '<div data-slot="empty"><div data-slot="empty-header"><div data-slot="empty-title" role="heading" aria-level="1">Page not found</div><div>This address doesn’t match any page of the admin.</div></div></div>',
    ),
    good: page(`<h1>Messages</h1>${SCRAPERS}`),
  },
  {
    rule: "route.not-found",
    when: "a band tile cannot load its counts",
    defects: [],
    bad: page(
      band(
        tile("count", "Runs", "0"),
        '<div data-slot="metrics-tile" data-kind="breakdown"><span>By status</span><span role="alert">Couldn’t load <button type="button">Retry</button></span></div>',
      ),
    ),
    good: page(band(tile("count", "Runs", "0"), tile("breakdown", "By status", "2"))),
  },
  {
    rule: "content.raw-label",
    when: "a header glues a time window to its word",
    defects: [],
    bad: page(grid(["Name", "Searches24h", "Cost usd"], [["Ryanair", "0", "$0.10"]])),
    good: page(grid(["Name", "Searches (24 h)", "Cost"], [["Ryanair", "0", "$0.10"]])),
  },
  {
    rule: "content.raw-label",
    when: "a tile names a raw field",
    defects: [],
    bad: page(band(tile("value", "Average searches24h", "0"))),
    good: page(band(tile("value", "Searches in 24 hours", "12"))),
  },
  {
    rule: "identity.person-dot",
    when: "an account titled by a masked email carries a dot",
    defects: [],
    bad: page(grid(["Email", "Name"], [[marked(DOT, "q•••@qa.example.invalid"), "QA Local"]])),
    good: page(
      grid(
        ["Email", "Name"],
        [[marked(AVATAR.replace("{}", "Q"), "q•••@qa.example.invalid"), "QA Local"]],
      ),
    ),
  },
  {
    rule: "identity.dot-only",
    when: "named airlines carry only a dot",
    defects: [],
    bad: page(SCRAPERS),
    good: page(
      grid(
        ["Name", "State"],
        AIRLINES.map((name) => [monogram(name), "Switched off"]),
      ),
    ),
  },
  {
    rule: "identity.dot-only",
    when: "rows named after a repeated customer carry a dot",
    defects: [],
    bad: page(SCRAPERS),
    good: page(
      grid(
        ["Customer", "Weight"],
        [...AIRLINES, ...AIRLINES].map((name) => [marked(DOT, name), "12"]),
      ),
    ),
  },
  {
    rule: "identity.dot-only",
    when: "a tree of named regions marks its rows with dots",
    defects: [],
    bad: page(SCRAPERS),
    good: page(
      grid(
        ["Name", "Kind"],
        AIRLINES.map((name) => [
          `<button type="button" aria-label="Collapse ${name}"><svg data-slot="tree-toggle" width="12" height="12"></svg></button>${marked(DOT, name)}`,
          "Region",
        ]),
      ),
    ),
  },
  {
    rule: "data.key-value-table",
    when: "statistics are a label and value table",
    defects: [],
    bad: page(
      grid(
        ["Label", "Value"],
        [
          [marked(DOT, "Cars"), "0"],
          [marked(DOT, "Trips with a car"), "0 of 49 (0 %)"],
        ],
      ),
    ),
    good: page(
      '<dl data-slot="facts" style="display:grid;grid-template-columns:repeat(2,1fr);gap:12px"><div><dt>Cars</dt><dd>0</dd></div><div><dt>Trips with a car</dt><dd>0 of 49</dd></div></dl>',
    ),
  },
  {
    rule: "data.thread-as-table",
    when: "chat messages are a role and text table",
    defects: [],
    bad: thread(CONVERSATION, false),
    good: thread(CONVERSATION, true),
  },
  {
    rule: "data.constant-column",
    when: "a flag reads No in every row",
    defects: [],
    bad: page(
      grid(
        ["Email", "Google"],
        ACCOUNTS.map((email) => [email, "No"]),
      ),
    ),
    good: page(
      grid(
        ["Email", "Google"],
        ACCOUNTS.map((email, index) => [email, index % 3 === 0 ? "Yes" : "No"]),
      ),
    ),
  },
  {
    rule: "data.media-without-picture",
    when: "an images section lists its items as sizes without a picture",
    defects: [],
    bad: page(
      `<section><h2>Images</h2><ul>${PICTURES.map(() => "<li>64 × 64</li>").join("")}</ul></section>`,
    ),
    good: page(
      `<section><h2>Images</h2><ul>${PICTURES.map((src) => `<li><img src="${src}" alt="" width="64" height="64"></li>`).join("")}</ul></section>`,
    ),
  },
  {
    rule: "data.gallery-without-pictures",
    when: "a gallery view shows its cards without a single picture",
    defects: [],
    bad: page(
      ["Lot 1", "Lot 2", "Lot 3"]
        .map(
          (title) =>
            `<article data-slot="gallery-card" style="display:block;width:200px;padding:8px"><span>No image</span><h3>${title}</h3></article>`,
        )
        .join(""),
    ),
    good: page(
      ["Lot 1", "Lot 2", "Lot 3"]
        .map(
          (title, index) =>
            `<article data-slot="gallery-card" style="display:block;width:200px;padding:8px">${index === 0 ? `<img src="${PICTURES[0] ?? ""}" alt="" width="64" height="64">` : "<span>No image</span>"}<h3>${title}</h3></article>`,
        )
        .join(""),
    ),
  },
  {
    rule: "data.picture-as-link",
    when: "a detail shows the address of a picture as a link instead of the picture",
    defects: [],
    bad: page(
      '<dl><dt>Original</dt><dd><a href="https://cdn.example.test/lots/47890915/front.jpg">cdn.example.test/…/front.jpg</a></dd></dl>',
    ),
    good: page(
      `<dl><dt>Original</dt><dd><a href="https://cdn.example.test/lots/47890915/front.jpg"><img src="${PICTURES[0] ?? ""}" alt="" width="32" height="32"></a></dd><dt>Site</dt><dd><a href="https://cdn.example.test/lots/47890915">cdn.example.test/lots/47890915</a></dd></dl>`,
    ),
  },
  {
    rule: "data.broken-picture",
    when: "a picture on the page does not load",
    defects: [],
    bad: page(
      '<section><h2>Photo</h2><img src="data:image/gif;base64,AAAA" alt="" width="64" height="64"></section>',
    ),
    good: page(
      `<section><h2>Photo</h2><img src="${PICTURES[0] ?? ""}" alt="" width="64" height="64"></section>`,
    ),
  },
  {
    rule: "data.duplicate-column",
    when: "the title and a relation chip show the same trip",
    defects: [],
    bad: page(
      grid(
        ["Trip", "Trip ID", "Cost"],
        TRIPS.map((trip) => [trip, trip, "$0.0003"]),
      ),
    ),
    good: page(
      grid(
        ["Trip", "Kind", "Cost"],
        TRIPS.map((trip) => [trip, "Draft", "$0.0003"]),
      ),
    ),
  },
  {
    rule: "data.duplicate-column",
    when: "two time columns read alike because the times are close",
    defects: [],
    bad: page(
      grid(
        ["Trip", "Trip ID", "Created at"],
        TRIPS.map((trip) => [trip, trip, "2 hours ago"]),
      ),
    ),
    good: page(
      grid(
        ["Trip", "Created at", "Finished at"],
        TRIPS.map((trip) => [
          trip,
          '<time datetime="2026-12-06T19:09:59Z">2 hours ago</time>',
          '<time datetime="2026-12-06T19:10:04Z">2 hours ago</time>',
        ]),
      ),
    ),
  },
  {
    rule: "content.dev-text",
    when: "an email address is split into parts by its markup",
    defects: [],
    bad: page("<div><span>admin.lists.orders</span></div>"),
    good: page("<div><span>ops</span>@<span>qa.example.invalid</span></div>"),
  },
  {
    rule: "kpi.trivial-tile",
    when: "a full list of three rows shows page averages",
    defects: [],
    bad: page(
      `${band(tile("count", "Low-cost scrapers", "3"), tile("value", "Average searches", "0", PAGE_CHIP))}${SCRAPERS}`,
    ),
    good: page(`${band(tile("count", "Low-cost scrapers", "3"))}${SCRAPERS}`),
  },
  {
    rule: "format.money-digits",
    when: "a header shows every source decimal",
    defects: [],
    bad: page("<header><h1>Weekend in Amsterdam</h1><span>$0.004549517</span></header>"),
    good: page("<header><h1>Weekend in Amsterdam</h1><span>$0.0045</span></header>"),
  },
  {
    rule: "format.money-digits",
    when: "a tile rounds amounts under a cent to zero",
    defects: [],
    bad: page(
      `${band(tile("value", "Average cost", "$0.00"))}${grid(["Trip", "Cost"], [["Rome in June", "$0.0003"]])}`,
    ),
    good: page(
      `${band(tile("value", "Average cost", "$0.0004"))}${grid(["Trip", "Cost"], [["Rome in June", "$0.0003"]])}`,
    ),
  },
  {
    rule: "nav.budget",
    when: "a menu group holds ten entries",
    defects: [],
    bad: sidebar([7, 1, 10, 2, 1]),
    good: sidebar([7, 1, 5, 2]),
    view: { width: 1440, height: 900 },
  },
  {
    rule: "record.section-order",
    when: "who read a chat sits above its messages",
    defects: [],
    bad: page(`<h1>Weekend in Amsterdam</h1>${readings()}${messages()}`),
    good: page(`<h1>Weekend in Amsterdam</h1>${messages()}${readings()}`),
  },
  {
    rule: "content.enum-alarm",
    when: "a unit of a provider gets a red dot",
    defects: [],
    bad: provider(chip("red", "Units")),
    good: provider(chip("violet", "Units")),
  },
  {
    rule: "content.dangling-separator",
    when: "a card line ends with a dot before an empty source",
    defects: [],
    bad: checkTiles(["<span>Unknown</span>", "<span></span>"]),
    good: checkTiles(["<span>Unknown</span>"]),
  },
];
