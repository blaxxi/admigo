import type { PageKind, RuleId, Scheme, SidebarState } from "../shared.ts";

export interface FixtureView {
  readonly width?: number;
  readonly height?: number;
  readonly scheme?: Scheme;
  readonly pageKind?: PageKind;
  readonly sidebar?: SidebarState;
  readonly touch?: boolean;
}

export interface Fixture {
  readonly rule: RuleId;
  readonly when: string;
  readonly defects: readonly number[];
  readonly bad: string;
  readonly good: string;
  readonly view?: FixtureView;
}

const BASE_CSS =
  "*{box-sizing:border-box}body{margin:0;font:13px/20px Arial,sans-serif;color:#111;background:#fff}button{font:inherit;height:30px;padding:0 10px;border:1px solid #ccc;border-radius:6px;background:#fff}";

export function documentOf(body: string, css = ""): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Fixture</title><style>${BASE_CSS}${css}</style></head><body>${body}</body></html>`;
}

const HERO_NUMBER =
  "<script>customElements.define('hero-number',class extends HTMLElement{connectedCallback(){this.attachShadow({mode:'open'}).innerHTML='<span>$221,93</span><span style=\\'position:relative\\'><span style=\\'position:absolute;top:-1.2em\\'>8</span>9<span style=\\'position:absolute;top:1.2em\\'>0</span></span>';}});</script>";

const CARD = "border:1px solid #ddd;border-radius:12px;background:#fff";
const SVG_PATH_A = '<path d="M4 4h16v16H4z" fill="currentColor"/>';
const SVG_PATH_B = '<path d="M12 2l10 20H2z" fill="currentColor"/>';
const SVG_PATH_C = '<circle cx="12" cy="12" r="9" fill="currentColor"/>';

function icon(path: string, size: number): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
}

function kpiCard(path: string): string {
  return `<div data-slot="card" style="${CARD};padding:16px">${icon(path, 16)}<div>Revenue</div></div>`;
}

function rows(count: number): string {
  return Array.from(
    { length: count },
    (_, index) => `<tr><td>#${index + 1}</td><td>Amara Okafor</td><td>$184.50</td></tr>`,
  ).join("");
}

function userCardRing(padding: string): string {
  return `<button style="display:flex;align-items:center;gap:8px;height:32px;overflow:hidden;border:0;padding:${padding}"><span data-slot="avatar" style="width:24px;height:24px;border-radius:50%;background:#ddd;box-shadow:0 0 0 2px #3355ff"></span>Amara Okafor</button>`;
}

function borderedRows(count: number): string {
  return rows(count).replaceAll("<td>", '<td style="border-bottom:1px solid #ccc">');
}

const SCREEN_READER_ONLY =
  "position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0";

function loadingRows(count: number, idOf: (id: string) => string): string {
  return Array.from(
    { length: count },
    (_, index) =>
      `<tr><td>${idOf(`#${String(index + 1)}`)}<span style="display:inline-block;width:80px;height:12px;background:#eee"></span></td><td>Amara Okafor</td><td>$184.50</td></tr>`,
  ).join("");
}

function gridTable(css: string): string {
  return documentOf(
    table(HEAD, rows(3)),
    `th,td{border-bottom:1px solid #ddd}${css}th:last-child,td:last-child{border-right:0}`,
  );
}

function separatorTable(header: string, row: string): string {
  return documentOf(
    table(HEAD, rows(3)),
    `th{border-bottom:1px solid ${header}}td{border-bottom:1px solid ${row}}`,
  );
}

function userCard(height: number, lines: string): string {
  return `<button style="height:${String(height)}px;display:flex;align-items:center;gap:8px;padding:0 8px;line-height:16px"><span data-slot="avatar" style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;background:#ddd;font-size:11px;line-height:28px">AO</span><span style="display:flex;flex-direction:column">${lines}</span></button>`;
}

function markers(radius: string): string {
  const marker = `<span style="width:32px;height:32px;border:2px solid #fff;border-radius:${radius};background:#3355ff;box-sizing:border-box"></span>`;
  return documentOf(
    `<main style="display:block;width:600px;background:#eee;padding:20px"><div style="display:flex;gap:2px">${marker}${marker}</div></main>`,
  );
}

function table(head: string, body: string, style = "width:100%"): string {
  return `<table style="${style};border-collapse:collapse"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

const HEAD = "<th>Order</th><th>Customer</th><th>Total</th>";

function cardGrid(style: string, heights: readonly number[], columns: number): string {
  const cards = heights
    .map((height) => `<div data-slot="card" style="${CARD};height:${height}px"></div>`)
    .join("");
  return `<div style="display:grid;grid-template-columns:repeat(${columns},1fr);gap:12px;width:600px;${style}">${cards}</div>`;
}

function rail(items: string, gap = 4): string {
  return `<div data-slot="sidebar" data-state="collapsed"><div data-slot="sidebar-inner" style="width:48px;padding:8px;display:flex;flex-direction:column;gap:${gap}px"><div data-slot="sidebar-group" style="display:flex;flex-direction:column;gap:${gap}px">${items}</div></div></div><main><h1>Orders</h1></main>`;
}

function railItem(content: string, style = "width:32px;height:32px"): string {
  return `<a href="#x" aria-label="Orders" style="display:flex;align-items:center;justify-content:center;${style}">${content}</a>`;
}

function railWithFooter(groupGap: number, footerGap: number): string {
  const item = railItem(icon(SVG_PATH_A, 16));
  return `<div data-slot="sidebar" data-state="collapsed"><div data-slot="sidebar-inner" style="width:48px;padding:8px;display:flex;flex-direction:column"><div data-slot="sidebar-group" style="display:flex;flex-direction:column;gap:4px">${item}</div><div data-slot="sidebar-group" style="display:flex;flex-direction:column;gap:4px;margin-top:${groupGap}px">${item}</div><div data-slot="sidebar-footer" style="margin-top:${footerGap}px">${item}</div></div></div><main><h1>Orders</h1></main>`;
}

const RAIL_VIEW: FixtureView = { sidebar: "collapsed" };

function tabs(indicator: string, tabPadding: string): string {
  return `<div role="tablist" style="display:flex;gap:16px;border-bottom:1px solid #ddd;width:400px"><button role="tab" aria-selected="true" style="position:relative;height:32px;padding:${tabPadding};border:0;border-radius:0;background:none">All orders${indicator}</button><button role="tab" aria-selected="false" style="height:32px;padding:${tabPadding};border:0;background:none">Paid</button></div>`;
}

function countTabs(inactiveCount: string): string {
  return `<div role="tablist" style="display:flex;gap:16px"><button role="tab" aria-selected="true" style="border:0;background:none">All <span style="font-size:12px;line-height:18px;padding:0 6px;border-radius:999px;background:#e6ecff">12</span></button><button role="tab" aria-selected="false" style="border:0;background:none">Paid ${inactiveCount}</button></div>`;
}

function strip(color: string): string {
  const segment = `<div style="flex:1;background:${color}"></div>`;
  return `<div style="display:flex;gap:1px;width:600px;height:6px">${segment}${segment}${segment}</div>`;
}

function chartCard(shapes: string): string {
  return `<div data-slot="card" style="${CARD};width:600px;padding:16px"><svg width="566" height="200" viewBox="0 0 566 200">${shapes}</svg></div>`;
}

const CENTERED_DONUT = [
  '<path d="M283 20 A80 80 0 0 1 363 100 L323 100 A40 40 0 0 0 283 60 Z" fill="#4a6cf7"/>',
  '<path d="M363 100 A80 80 0 0 1 283 180 L283 140 A40 40 0 0 0 323 100 Z" fill="#22a06b"/>',
  '<path d="M283 180 A80 80 0 0 1 283 20 L283 60 A40 40 0 0 0 283 140 Z" fill="#e2b203"/>',
].join("");

const BARS = [0, 1, 2, 3, 4, 5]
  .map((index) => `<rect x="${index * 94}" y="40" width="80" height="160" fill="#4a6cf7"/>`)
  .join("");

const RINGS = [40, 60, 80]
  .map(
    (radius) =>
      `<circle cx="283" cy="100" r="${radius}" fill="none" stroke="#4a6cf7" stroke-width="8"/>`,
  )
  .join("");

function header(blocks: string, inset = 24): string {
  return `<main style="display:block;padding-top:16px">${blocks}<table style="width:100%;border-collapse:collapse"><thead><tr><th style="text-align:start;padding:0 0 0 ${inset}px">Order</th><th>Total</th></tr></thead><tbody><tr><td style="padding-inline-start:${inset}px">#1</td><td>$1</td></tr></tbody></table></main>`;
}

function belowTheFold(scrollerStyle: string): string {
  return `<main style="display:block"><div style="height:1000px"></div><div style="${scrollerStyle}"><table style="width:100%;border-collapse:collapse"><thead style="position:sticky;top:0;background:#fff"><tr>${HEAD}</tr></thead><tbody>${rows(40)}</tbody></table></div><div style="height:200px"></div></main>`;
}

function shortTableInPanel(overflow: string): string {
  return `<main style="display:block;height:100vh;${overflow}"><div style="height:700px"></div><table style="width:100%;border-collapse:collapse"><thead><tr>${HEAD}</tr></thead><tbody>${rows(6)}</tbody></table><div style="height:2000px"></div></main>`;
}

function clipped(padding: string, width: string): string {
  return `<div data-slot="sidebar" style="width:200px;overflow:hidden;padding:${padding}"><input aria-label="Search" style="display:block;width:${width};height:30px;border:1px solid #ccc;border-radius:6px;box-shadow:0 0 0 3px rgb(51 85 255 / 0.4)"></div>`;
}

function titleWithBadge(align: string): string {
  return `<main><div style="display:flex;${align};gap:8px;height:40px"><h1 style="margin:0;font-size:20px;line-height:28px">Categories</h1><span style="font-size:12px;line-height:18px;padding:0 6px;border-radius:999px;background:#eef">12</span></div></main>`;
}

function titleWithTile(align: string): string {
  return `<main><div style="display:flex;${align};gap:8px"><span style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;background:#eee;border-radius:8px">${icon(SVG_PATH_A, 16)}</span><h1 style="margin:0;font-size:20px;line-height:40px">Categories</h1></div></main>`;
}

const NEAR_TABS = [
  ["Overview", 0],
  ["Billing history", 0],
  ["Usage and limits", 0],
  ["Members", 0],
  ["Access tokens", 0],
] as const;
const FAR_TABS = [
  ["Overview", 61],
  ["Activity", 81],
  ["Comments they wrote", 167],
  ["Tasks they created", 143],
] as const;

function scrolledTabs(
  inset: number,
  tabs: readonly (readonly [string, number])[],
  scroll: number,
): string {
  const buttons = tabs
    .map(
      ([label, width], index) =>
        `<button role="tab" aria-selected="${String(index === tabs.length - 1)}" style="flex:none;border:0;padding:0${width > 0 ? `;width:${String(width)}px;text-align:start` : ""}">${label}</button>`,
    )
    .join("");
  return `<main style="display:block;width:390px"><h1 style="margin:0;padding:16px 16px 8px;font-size:20px">Acme</h1><div role="tablist" id="strip" style="display:flex;gap:16px;margin-inline-start:${String(inset)}px;margin-inline-end:16px;overflow-x:auto;border-bottom:1px solid #ddd">${buttons}</div></main><script>document.getElementById("strip").scrollLeft=${String(scroll)};</script>`;
}

function titleRow(inset: number): string {
  return `<nav aria-label="Breadcrumb" style="padding-inline-start:24px">Store</nav><div style="display:flex;align-items:center;gap:8px;padding-inline-start:${inset}px"><span style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;background:#eee;border-radius:8px">${icon(SVG_PATH_A, 16)}</span><h1 style="margin:0;font-size:20px">Orders</h1></div>`;
}

function scrollingList(scrollerStyle: string, headStyle: string): string {
  return `<main style="display:flex;flex-direction:column;height:400px;overflow:hidden"><div style="${scrollerStyle}"><table style="width:100%;border-collapse:collapse"><thead style="${headStyle}"><tr>${HEAD}</tr></thead><tbody>${rows(40)}</tbody></table></div></main>`;
}

const GRID_CELL =
  "padding:0 8px;height:36px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;border-bottom:1px solid #eee;text-align:start";

interface GridColumn {
  readonly label: string;
  readonly width: number;
  readonly values: readonly string[];
  readonly head?: string;
  readonly cell?: string;
  readonly floor?: boolean;
  readonly grows?: boolean;
}

function grid(columns: readonly GridColumn[]): string {
  const total = columns.reduce((sum, column) => sum + column.width, 0);
  const cols = columns.map((column) => `<col style="width:${column.width}px">`).join("");
  const head = columns
    .map(
      (column) =>
        `<th${column.floor === true ? " data-floor" : ""}${column.grows === true ? " data-grows" : ""} style="${GRID_CELL};${column.head ?? ""}">${column.label}</th>`,
    )
    .join("");
  const count = Math.max(...columns.map((column) => column.values.length));
  const body = Array.from(
    { length: count },
    (_, row) =>
      `<tr>${columns.map((column) => `<td style="${GRID_CELL};${column.cell ?? ""}"><span style="display:block;overflow:hidden;text-overflow:ellipsis">${column.values[row % column.values.length] ?? ""}</span></td>`).join("")}</tr>`,
  ).join("");
  return `<main style="display:block;width:${total}px"><table style="table-layout:fixed;width:${total}px;border-collapse:separate;border-spacing:0"><colgroup>${cols}</colgroup><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></main>`;
}

function pairCells(value: string, secondary: string): string {
  const cut = "min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
  const cell = `<td style="${GRID_CELL}"><span style="display:flex;flex-direction:column;min-width:0"><span style="${cut}">${value}</span><span style="${cut};font-size:12px">${secondary}</span></span></td>`;
  return `<main style="display:block;width:160px"><table style="table-layout:fixed;width:160px;border-collapse:separate;border-spacing:0"><thead><tr><th style="${GRID_CELL}">Parcel</th></tr></thead><tbody><tr>${cell}</tr></tbody></table></main>`;
}

const NAMES = ["Amara Okafor", "Wanda Mills", "Max Wolfe", "Lena Brandt"];
const DATETIMES = ["Nov 22, 2025, 4:18 PM", "Dec 1, 2025, 10:29 AM", "Nov 2, 2025, 9:05 AM"];
const EMAILS = ["amara.okafor@example.com", "wanda.mills@example.com"];
const MODELS = ["google/gemini-2.5-flash-preview-09-2025"];
const BLANKS = [""];
const LONG_PAGE = 48;

function shadowCount(width: number): string {
  return `<x-count style="display:inline-block"><template shadowrootmode="open"><span style="display:inline-block;width:${width}px;background:#eee">+2</span></template></x-count>`;
}

function phoneList(): string {
  return `<span style="display:flex;align-items:center;gap:6px"><a href="tel:+4917641486557" style="min-width:0;overflow:hidden;text-overflow:ellipsis">+49 176 41486557</a><span style="flex:none;font-size:12px">Mobile</span>${shadowCount(21)}</span>`;
}

function spacer(width: number): GridColumn {
  return { label: "", width, values: BLANKS };
}

function popup(width: number, items: string): string {
  return `<div role="listbox" aria-label="Category" style="position:fixed;top:40px;left:16px;width:${width}px;padding:4px;border:1px solid #ddd;background:#fff">${items}</div>`;
}

const OPTIONS = ["Lighting", "Desk lamps", "Floor lamps"]
  .map(
    (label) =>
      `<div role="option" style="height:28px;padding:0 8px;line-height:28px">${label}</div>`,
  )
  .join("");

const PATH_OPTIONS = ["Lighting › Desk lamps › Adjustable arms", "Lighting › Floor lamps"]
  .map(
    (label) =>
      `<div role="option" style="height:28px;padding:0 8px;line-height:28px">${label}</div>`,
  )
  .join("");

function filterBar(barWidth: number): string {
  return `<div role="toolbar" aria-label="View" style="display:flex;gap:8px;width:520px;height:40px;align-items:center"><div data-slot="filter-bar" style="display:flex;gap:4px;overflow:hidden;width:${barWidth}px;flex:none"><span style="flex:none;height:28px;display:flex;align-items:center;padding:0 6px;border:1px solid #ddd;border-radius:6px">Category Lighting</span><button style="flex:none;width:80px">+ Filter</button></div><input aria-label="Search" style="width:200px;height:28px"></div>`;
}

function navRail(active: string, extra: string): string {
  return `<div data-slot="sidebar" data-state="expanded" style="width:240px;padding:8px"><ul style="position:relative;list-style:none;margin:0;padding:0">${extra}<li><a href="#home" aria-current="page" style="position:relative;display:flex;height:28px;align-items:center;padding:0 8px;border-radius:6px;${active}">Home</a></li><li><a href="#orders" style="position:relative;display:flex;height:28px;align-items:center;padding:0 8px">Orders</a></li></ul></div>`;
}

function listBlocks(checkboxInset: number, footer: string): string {
  return `<main style="display:block;width:800px"><div role="toolbar" aria-label="View" style="display:flex;padding-inline-start:16px;height:40px;align-items:center"><a href="#all" style="display:flex;align-items:center;height:28px;padding:0 8px">All orders</a></div><table style="border-collapse:collapse;width:100%"><thead><tr><th style="width:40px;padding:0 0 0 ${checkboxInset}px;text-align:start"><input type="checkbox" aria-label="Select all" style="margin:0;width:16px;height:16px"></th><th style="text-align:start">Order</th></tr></thead><tbody><tr><td></td><td>#1</td></tr></tbody></table><footer style="display:flex;padding:0 16px">${footer}</footer></main>`;
}

function pageBlocks(sectionInset: number): string {
  return `<main style="display:block;padding-top:16px"><nav aria-label="Breadcrumb" style="padding-inline-start:60px">Store</nav><div style="display:flex;align-items:center;padding-inline-start:24px"><h1 style="margin:0;font-size:20px">Home</h1></div><section style="padding-inline-start:${sectionInset}px"><h2 style="margin:0;font-size:14px">Today</h2><p>Gross volume</p></section></main>`;
}

const SEGMENTED_CSS =
  "[role=group]{display:inline-flex;gap:2px;height:32px;border:1px solid #bbb;border-radius:6px;background:#f2f2f2;position:relative}[role=group] button{height:auto;border:0;background:none;padding:0 10px}[role=group] [aria-pressed=true]{background:#fff;box-shadow:0 0 0 1px #ccc}";

function segmented(track: string, selected: string): string {
  return `<div role="group" aria-label="Status" style="${track}"><button aria-pressed="true" style="${selected}">Draft</button><button aria-pressed="false">Active</button><button aria-pressed="false">Archived</button></div>`;
}

function thumbed(thumb: string): string {
  return `<div role="group" aria-label="Layout" style="padding:2px"><span data-slot="segment-thumb" aria-hidden="true" style="position:absolute;left:2px;width:60px;border-radius:4px;background:#fff;${thumb}"></span><button aria-pressed="true" style="position:relative;width:60px">Table</button><button aria-pressed="false" style="position:relative">Board</button></div>`;
}

function railPage(mainInset: number): string {
  return `<main style="display:grid;grid-template-columns:minmax(0,1fr) 300px;width:1100px"><header style="grid-column:1;padding:16px 24px"><h1 style="margin:0;font-size:20px">Orbit floor lamp</h1></header><aside data-panel style="grid-column:2;grid-row:1 / span 2;padding:16px 24px"><div style="height:240px;background:#eee"></div><section><h2 style="margin:0;font-size:14px">Category</h2><p style="margin:0">Lighting</p></section></aside><div data-panel style="grid-column:1;padding:16px ${String(mainInset)}px"><section><h2 style="margin:0;font-size:14px">Images</h2><p style="margin:0">Four images</p></section></div></main>`;
}

function recordSections(gap: number): string {
  return `<main style="display:block;width:700px;padding:16px"><h1 style="margin:0;font-size:20px">Orbit floor lamp</h1><div style="height:${String(gap)}px"></div><section><h2 style="margin:0;font-size:14px">Images</h2><p style="margin:0">Four images</p></section><section style="margin-top:20px"><h2 style="margin:0;font-size:14px">Tags</h2><p style="margin:0">Sustainable</p></section></main>`;
}

export const FIXTURES: readonly Fixture[] = [
  {
    rule: "overflow.text",
    when: "a label is clipped inside a fixed-width button",
    defects: [],
    bad: documentOf(
      '<button style="width:60px;overflow:hidden;white-space:nowrap">Export all orders</button>',
    ),
    good: documentOf(
      '<button style="width:60px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">Export all orders</button>',
    ),
  },
  {
    rule: "overflow.text",
    when: "a label spills out of its box",
    defects: [],
    bad: documentOf('<div style="width:50px;white-space:nowrap">Very long label text</div>'),
    good: documentOf('<div style="width:200px;white-space:nowrap">Very long label text</div>'),
  },
  {
    rule: "overflow.text",
    when: "a skip link spills while it is not visually hidden",
    defects: [],
    bad: documentOf(
      '<a href="#m" style="position:absolute;width:24px;white-space:nowrap;overflow:hidden">Skip to content</a>',
    ),
    good: documentOf(
      '<a href="#m" style="position:absolute;width:24px;white-space:nowrap;overflow:hidden;clip-path:inset(50%)">Skip to content</a>',
    ),
  },
  {
    rule: "overflow.text",
    when: "a collapsed label is partly cut instead of fully hidden",
    defects: [10],
    bad: documentOf(
      '<button style="width:32px;overflow:hidden;white-space:nowrap;padding:0 0 0 20px">Search</button>',
    ),
    good: documentOf(
      '<button style="width:32px;overflow:hidden;white-space:nowrap;padding:0 0 0 40px">Search</button>',
    ),
  },
  {
    rule: "scale.card-padding",
    when: "a top-level card is unpadded while an inline alert sits in a padded card",
    defects: [],
    bad: documentOf(
      `<div data-slot="card" style="${CARD};width:300px;padding:0"><div>Revenue</div></div>`,
    ),
    good: documentOf(
      `<div data-slot="card" style="${CARD};width:300px;padding:16px"><div role="alert" style="${CARD};padding:0">Couldn't load</div></div>`,
    ),
  },
  {
    rule: "overflow.avatar",
    when: "initials are too large for the circle",
    defects: [4],
    bad: documentOf(
      '<span data-slot="avatar" style="display:inline-flex;width:20px;height:20px;border-radius:50%;background:#ddd;align-items:center;justify-content:center;font-size:14px;font-weight:600">AO</span>',
    ),
    good: documentOf(
      '<span data-slot="avatar" style="display:inline-flex;width:20px;height:20px;border-radius:50%;background:#ddd;align-items:center;justify-content:center;font-size:8px;font-weight:600">AO</span>',
    ),
  },
  {
    rule: "overflow.avatar",
    when: "initials crowd the edge of a large circle",
    defects: [4],
    bad: documentOf(
      '<span data-slot="avatar" style="display:inline-flex;width:48px;height:48px;border-radius:50%;background:#ddd;align-items:center;justify-content:center;font-size:40px">M</span>',
    ),
    good: documentOf(
      '<span data-slot="avatar" style="display:inline-flex;width:48px;height:48px;border-radius:50%;background:#ddd;align-items:center;justify-content:center;font-size:28px">M</span>',
    ),
  },
  {
    rule: "void.card",
    when: "a fixed-height card holds one short line",
    defects: [13, 14],
    bad: documentOf(
      `<div data-slot="card" style="${CARD};width:300px;height:200px;padding:16px"><div>Revenue</div><div style="font-size:24px;line-height:32px">$12,400</div></div>`,
    ),
    good: documentOf(
      `<div data-slot="card" style="${CARD};width:300px;padding:16px"><div>Revenue</div><div style="font-size:24px;line-height:32px">$12,400</div></div>`,
    ),
  },
  {
    rule: "void.card",
    when: "a framed list holds one padded row of two short lines",
    defects: [13, 14],
    bad: documentOf(
      `<ul style="${CARD};width:600px;margin:0;padding:0;list-style:none"><li style="padding:12px;min-height:120px"><div>Revision 1</div><div style="font-size:12px;line-height:16px">Not processed</div></li></ul>`,
    ),
    good: documentOf(
      `<ul style="${CARD};width:600px;margin:0;padding:0;list-style:none"><li style="padding:12px"><div>Revision 1</div><div style="font-size:12px;line-height:16px">Not processed</div></li></ul>`,
    ),
  },
  {
    rule: "void.card",
    when: "an empty box is drawn, while a framed image is content",
    defects: [13],
    bad: documentOf(`<div style="${CARD};width:300px;height:200px"></div>`),
    good: documentOf(
      `<img alt="" style="${CARD};width:300px;height:200px" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 4 3'%3E%3Crect width='4' height='3' fill='%23eee'/%3E%3C/svg%3E">`,
    ),
  },
  {
    rule: "void.band",
    when: "an empty band separates breadcrumbs and the title",
    defects: [2],
    bad: documentOf(
      header(
        '<nav aria-label="Breadcrumb" style="padding-inline-start:24px">Store</nav><div style="height:40px"></div><h1 style="margin:0;padding-inline-start:24px;font-size:20px">Orders</h1>',
      ),
    ),
    good: documentOf(
      header(
        '<nav aria-label="Breadcrumb" style="padding-inline-start:24px">Store</nav><h1 style="margin:8px 0;padding-inline-start:24px;font-size:20px">Orders</h1>',
      ),
    ),
  },
  {
    rule: "void.grid-gap",
    when: "grid rows are pushed apart beyond the gap",
    defects: [15],
    bad: documentOf(cardGrid("height:300px;align-content:space-between", [60, 60, 60, 60], 2)),
    good: documentOf(cardGrid("", [60, 60, 60, 60], 2)),
  },
  {
    rule: "grid.row-bottoms",
    when: "cards on one row have different heights",
    defects: [15, 16],
    bad: documentOf(cardGrid("align-items:start", [80, 120, 100], 3)),
    good: documentOf(cardGrid("", [80, 120, 100], 3).replaceAll(";height:", ";min-height:")),
  },
  {
    rule: "grid.row-fill",
    when: "a row of three cards sits in a four-column grid",
    defects: [15],
    bad: documentOf(cardGrid("", [80, 80, 80], 4)),
    good: documentOf(cardGrid("", [80, 80, 80], 3)),
  },
  {
    rule: "fill.table",
    when: "the table is narrower than its panel",
    defects: [6],
    bad: documentOf(
      `<main style="display:block;width:800px;border:1px solid #ddd">${table(HEAD, rows(3), "width:500px")}</main>`,
    ),
    good: documentOf(
      `<main style="display:block;width:800px;border:1px solid #ddd">${table(HEAD, rows(3))}</main>`,
    ),
  },
  {
    rule: "void.band",
    when: "the title leaves a blank band above the first record section",
    defects: [9],
    bad: documentOf(recordSections(120)),
    good: documentOf(recordSections(12)),
  },
  {
    rule: "fill.table",
    when: "a table beside an open preview panel stops short of the panel",
    defects: [6],
    bad: documentOf(
      `<main style="display:flex;width:1000px"><div style="flex:1;min-width:0">${table(HEAD, rows(3), "width:400px")}</div><aside style="width:400px;flex-shrink:0"><h1 style="margin:0">Order 22</h1></aside></main>`,
    ),
    good: documentOf(
      `<main style="display:flex;width:1000px"><div style="flex:1;min-width:0">${table(HEAD, rows(3))}</div><aside style="width:400px;flex-shrink:0"><h1 style="margin:0">Order 22</h1></aside></main>`,
    ),
  },
  {
    rule: "fill.table",
    when: "a wide table scrolls sideways under a preview panel",
    defects: [6],
    bad: documentOf(
      `<main style="display:flex;width:1000px"><div style="flex:1;min-width:0">${table(HEAD, rows(3), "width:300px")}</div><aside style="width:400px;flex-shrink:0"><p>Preview</p></aside></main>`,
    ),
    good: documentOf(
      `<main style="display:flex;width:1000px"><div style="flex:1;min-width:0;overflow-x:auto">${table(HEAD, rows(3), "width:900px")}</div><aside style="width:400px;flex-shrink:0"><p>Preview</p></aside></main>`,
    ),
  },
  {
    rule: "fill.table",
    when: "an empty filler column pads the right side",
    defects: [6],
    bad: documentOf(
      `<main style="display:block;width:800px">${table(`${HEAD}<th style="width:300px"></th>`, rows(3).replaceAll("</tr>", "<td></td></tr>"))}</main>`,
    ),
    good: documentOf(`<main style="display:block;width:800px">${table(HEAD, rows(3))}</main>`),
  },
  {
    rule: "fill.table",
    when: "a trailing empty spacer leaves an empty region beside the columns",
    defects: [6, 30],
    bad: documentOf(
      `<main style="display:block;width:800px">${table(`${HEAD}<th style="width:300px"></th>`, borderedRows(3).replaceAll("</tr>", '<td style="border-bottom:1px solid #ccc"></td></tr>'))}</main>`,
    ),
    good: documentOf(
      `<main style="display:block;width:800px">${table(`${HEAD}<th style="width:92px"></th>`, borderedRows(3).replaceAll("</tr>", '<td style="position:sticky;right:0;width:92px;border-bottom:1px solid #ccc"></td></tr>'))}</main>`,
    ),
  },
  {
    rule: "fill.table",
    when: "the table is narrower than the column panel it sits in",
    defects: [6],
    bad: documentOf(
      `<main style="display:flex;width:900px"><div data-panel style="width:600px">${table(HEAD, rows(3), "width:400px")}</div><aside style="width:300px"></aside></main>`,
    ),
    good: documentOf(
      `<main style="display:flex;width:900px"><div data-panel style="width:600px">${table(HEAD, rows(3))}</div><aside style="width:300px"></aside></main>`,
    ),
  },
  {
    rule: "table.id-width",
    when: "an order number column takes the slack of the table",
    defects: [6],
    bad: documentOf(
      `<main style="display:block;width:900px">${table('<th style="width:600px">Order</th><th>Customer</th><th>Total</th>', rows(3), "width:900px;table-layout:fixed")}</main>`,
    ),
    good: documentOf(
      `<main style="display:block;width:900px">${table('<th style="width:96px">Order</th><th>Customer</th><th>Total</th>', rows(3), "width:900px;table-layout:fixed")}</main>`,
    ),
  },
  {
    rule: "table.id-width",
    when: "a wide column shows identifiers instead of only naming them to screen readers",
    defects: [30],
    bad: documentOf(
      `<main style="display:block;width:900px">${table(
        '<th style="width:600px">Customer</th><th>Placed</th><th>Total</th>',
        loadingRows(3, (id) => `<span>${id}</span>`),
        "width:900px;table-layout:fixed",
      )}</main>`,
    ),
    good: documentOf(
      `<main style="display:block;width:900px">${table(
        '<th style="width:600px">Customer</th><th>Placed</th><th>Total</th>',
        loadingRows(3, (id) => `<span style="${SCREEN_READER_ONLY}">${id}</span>`),
        "width:900px;table-layout:fixed",
      )}</main>`,
    ),
  },
  {
    rule: "header.hairline",
    when: "a side panel header ends a pixel above the view bar beside it",
    defects: [2],
    bad: documentOf(
      '<main style="display:flex;width:900px"><aside style="width:240px"><header style="box-sizing:border-box;height:40px;border-bottom:1px solid #ddd">Categories</header></aside><div style="flex:1"><header data-slot="list-header" style="border-bottom:1px solid #ddd"><div style="height:40px">Filter</div></header></div></main>',
    ),
    good: documentOf(
      '<main style="display:flex;width:900px"><aside style="width:240px"><header style="box-sizing:content-box;height:40px;border-bottom:1px solid #ddd">Categories</header></aside><div style="flex:1"><header data-slot="list-header" style="border-bottom:1px solid #ddd"><div style="height:40px">Filter</div></header></div></main>',
    ),
  },
  {
    rule: "rail.full-height",
    when: "a side rail's hairline stops where its content ends",
    defects: [21],
    bad: documentOf(
      '<main style="display:flex;align-items:flex-start;height:600px"><div style="flex:1;height:600px"></div><aside style="width:320px;height:240px;border-left:1px solid #ddd">Preview</aside></main>',
    ),
    good: documentOf(
      '<main style="display:flex;height:600px"><div style="flex:1"></div><aside style="width:320px;border-left:1px solid #ddd">Preview</aside></main>',
    ),
  },
  {
    rule: "inset.symmetric",
    when: "a content column keeps a wider gap on the right than on the left",
    defects: [2],
    bad: documentOf(
      '<main style="display:block;width:1000px"><div data-panel style="padding:0 16px"><section style="max-width:800px;height:40px;border-top:1px solid #ddd">Basics</section></div></main>',
    ),
    good: documentOf(
      '<main style="display:block;width:1000px"><div data-panel style="padding:0 16px"><section style="height:40px;border-top:1px solid #ddd">Basics</section></div></main>',
    ),
  },
  {
    rule: "scroll.region",
    when: "a side rail pushes a form region wider than its scroller",
    defects: [21],
    bad: documentOf(
      '<main style="display:block;width:800px"><div style="display:flex;overflow-y:auto;height:200px"><div style="flex:1;min-width:600px">Fields</div><aside style="width:360px;flex-shrink:0">Preview</aside></div></main>',
    ),
    good: documentOf(
      '<main style="display:block;width:800px"><div style="display:flex;overflow-y:auto;height:200px"><div style="flex:1;min-width:0">Fields</div></div></main>',
    ),
  },
  {
    rule: "scroll.region",
    when: "a board or timeline scrolls sideways by design",
    defects: [21],
    bad: documentOf(
      '<main style="display:block;width:800px"><div style="display:flex;overflow-x:auto;gap:8px"><div style="flex:none;width:300px">Backlog</div><div style="flex:none;width:300px">To do</div><div style="flex:none;width:300px">Done</div></div></main>',
    ),
    good: documentOf(
      '<main style="display:block;width:800px"><div data-scroll="sideways" style="display:flex;overflow-x:auto;gap:8px"><div style="flex:none;width:300px">Backlog</div><div style="flex:none;width:300px">To do</div><div style="flex:none;width:300px">Done</div></div></main>',
    ),
  },
  {
    rule: "border.double",
    when: "an embedded table draws its own border right under the section's hairline",
    defects: [6],
    bad: documentOf(
      '<main style="display:block;width:600px"><section style="border-bottom:1px solid #ddd;height:40px"></section><div style="margin-top:1px;border-top:1px solid #ddd;height:80px"></div></main>',
    ),
    good: documentOf(
      '<main style="display:block;width:600px"><section style="border-bottom:1px solid #ddd;height:40px"></section><div style="height:80px"></div></main>',
    ),
  },
  {
    rule: "border.double",
    when: "two square tiles with rims sit 2px apart, unlike round map markers",
    defects: [6],
    bad: markers("4px"),
    good: markers("50%"),
  },
  {
    rule: "border.double",
    when: "a divider that starts a wrapped row is transparent next to the panel edge",
    defects: [6],
    bad: documentOf(
      '<main style="display:block;width:600px;margin-left:24px;border-left:1px solid #ddd;padding-left:2px"><div style="border-left:1px solid #ddd;height:40px"></div></main>',
    ),
    good: documentOf(
      '<main style="display:block;width:600px;margin-left:24px;border-left:1px solid #ddd;padding-left:2px"><div style="border-left:1px solid transparent;height:40px"></div></main>',
    ),
  },
  {
    rule: "border.double",
    when: "a row of a table in a scrolling page rests on a framed panel edge",
    defects: [6],
    bad: documentOf(
      '<main style="display:block;width:600px;height:200px;overflow:hidden;border:1px solid #ddd;box-sizing:border-box"><div style="height:160px"></div><div style="border-bottom:1px solid #ddd;height:36px"></div></main>',
    ),
    good: documentOf(
      '<main style="display:flex;flex-direction:column;width:600px;height:200px;overflow:hidden;border:1px solid #ddd;box-sizing:border-box"><article style="flex:1;min-height:0;overflow-y:auto"><div style="height:122px"></div><div style="overflow:auto"><table style="border-collapse:separate;border-spacing:0;width:100%"><tbody><tr><td style="border-bottom:1px solid #ddd;height:36px;padding:0">Row</td></tr><tr><td style="border-bottom:1px solid #ddd;height:36px;padding:0">Row</td></tr></tbody></table></div><div style="height:40px"></div></article></main>',
    ),
  },

  {
    rule: "void.band",
    when: "the page header leaves a blank band above the first chart",
    defects: [2],
    bad: documentOf(
      '<main style="display:block;width:800px"><h1 style="margin:0;font-size:16px;line-height:24px">Home</h1><div style="height:120px"></div><div data-chart style="height:96px;background:#eee"></div></main>',
    ),
    good: documentOf(
      '<main style="display:block;width:800px"><h1 style="margin:0;font-size:16px;line-height:24px">Home</h1><div data-chart style="margin-top:8px;height:96px;background:#eee"></div><div style="height:120px"></div><p style="margin:0">Recent</p></main>',
    ),
  },
  {
    rule: "fill.chart",
    when: "a donut sits centred in a wide card",
    defects: [17],
    bad: documentOf(chartCard(CENTERED_DONUT)),
    good: documentOf(chartCard(BARS)),
  },
  {
    rule: "chart.concentric-rings",
    when: "part-of-whole data is drawn as concentric rings",
    defects: [17],
    bad: documentOf(chartCard(RINGS)),
    good: documentOf(chartCard(CENTERED_DONUT)),
  },
  {
    rule: "baseline.group",
    when: "a marked value and delta pill are top-aligned",
    defects: [18],
    bad: documentOf(
      '<div data-baseline-group style="display:flex;align-items:flex-start;gap:8px"><span style="font-size:28px;line-height:36px">$12,400</span><span style="font-size:12px;line-height:20px;padding:0 6px;border-radius:999px;background:#e6f6ea">+4.2%</span></div>',
    ),
    good: documentOf(
      '<div data-baseline-group data-align="baseline"><span style="font-size:28px;line-height:36px">$12,400</span> <span style="display:inline-block;overflow:hidden;font-size:12px;line-height:20px;padding:0 6px;border-radius:999px;background:#e6f6ea">+4.2%</span></div>',
    ),
  },
  {
    rule: "baseline.group",
    when: "an unmarked delta pill hangs from the top of a taller value",
    defects: [18, 19],
    bad: documentOf(
      '<div style="display:flex;align-items:flex-start;gap:8px"><span style="font-size:28px;line-height:36px">$12,400</span><span style="font-size:12px;line-height:20px;padding:0 6px;border-radius:999px;background:#e6f6ea">+4.2%</span></div>',
    ),
    good: documentOf(
      '<div><span style="font-size:28px;line-height:36px">$12,400</span> <span style="display:inline-block;overflow:hidden;font-size:12px;line-height:20px;padding:0 6px;border-radius:999px;background:#e6f6ea">+4.2%</span></div>',
    ),
  },
  {
    rule: "clip.border",
    when: "a focus ring and border run past a clipping sidebar edge",
    defects: [21],
    bad: documentOf(clipped("0", "calc(100% - 0px)")),
    good: documentOf(clipped("6px", "100%")),
  },
  {
    rule: "clip.border",
    when: "a rounded panel touches the top and bottom of an overflow-hidden shell",
    defects: [21],
    bad: documentOf(
      `<div style="height:300px;overflow:hidden"><div style="${CARD};height:304px;margin-top:-2px">Panel</div></div>`,
    ),
    good: documentOf(
      `<div style="height:300px;overflow:hidden;padding:8px 0"><div style="${CARD};height:284px">Panel</div></div>`,
    ),
  },
  {
    rule: "clip.border",
    when: "a count pill overflows a nav that scrolls only vertically",
    defects: [21],
    bad: documentOf(
      '<nav style="width:120px;overflow-x:hidden;overflow-y:auto"><div style="display:flex;justify-content:space-between;width:124px">Orders<span style="border:1px solid #ccc;border-radius:999px;padding:0 6px">29</span></div></nav>',
    ),
    good: documentOf(
      '<nav style="width:120px;overflow-x:hidden;overflow-y:auto"><div style="display:flex;justify-content:space-between;width:112px">Orders<span style="border:1px solid #ccc;border-radius:999px;padding:0 6px">29</span></div></nav>',
    ),
  },
  {
    rule: "clip.border",
    when: "a row border is cut by an outer frame while an inner viewport scrolls it",
    defects: [21],
    bad: documentOf(
      `<div style="height:200px;overflow:hidden"><div style="height:260px">${table(HEAD, borderedRows(12))}</div></div>`,
    ),
    good: documentOf(
      `<div style="height:200px;overflow:hidden"><div style="height:200px;overflow:auto">${table(HEAD, borderedRows(12))}</div></div>`,
    ),
  },
  {
    rule: "clip.border",
    when: "a pill is clipped by a truncating cell wrapper rather than a tree connector",
    defects: [21],
    bad: documentOf(
      '<div style="height:20px;overflow:hidden"><span style="display:inline-block;margin-top:-2px;border:1px solid #ccc;background:#eee;border-radius:6px">Lighting</span></div>',
    ),
    good: documentOf(
      '<div style="height:20px;overflow:hidden"><span style="display:block;height:24px;margin-top:-2px;border-inline-start:1px solid #ccc;border-bottom:1px solid #ccc;width:8px"></span></div>',
    ),
  },
  {
    rule: "clip.glyph",
    when: "a truncated metric value trims its box to the cap height",
    defects: [],
    bad: documentOf(
      '<div style="width:240px"><span style="display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:20px;line-height:28px;text-box:trim-both cap alphabetic">2 weeks ago</span></div>',
    ),
    good: documentOf(
      '<div style="width:240px"><span style="display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:20px;line-height:28px;text-box:trim-both cap alphabetic;padding-block:0.3em;margin-block:-0.3em">2 weeks ago</span></div>',
    ),
  },
  {
    rule: "clip.glyph",
    when: "a clipping wrapper is shorter than the descenders of its text",
    defects: [],
    bad: documentOf(
      '<div style="height:14px;overflow:hidden;font-size:20px;line-height:14px">yesterday</div>',
    ),
    good: documentOf(
      '<div style="height:28px;overflow:hidden;font-size:20px;line-height:28px">yesterday</div>',
    ),
  },
  {
    rule: "align.optical-center",
    when: "an avatar beside a one-line name hangs low while a two-line stack is exempt",
    defects: [22],
    bad: documentOf(
      '<div style="display:flex;align-items:flex-end;gap:8px;height:40px"><span data-slot="avatar" style="width:20px;height:20px;border-radius:50%;background:#ddd"></span><span style="line-height:40px">Xander Mayer</span></div>',
    ),
    good: documentOf(
      '<div style="display:flex;align-items:center;gap:8px;position:relative"><span data-slot="avatar" style="width:20px;height:20px;border-radius:50%;background:#ddd"></span><span style="display:flex;flex-direction:column"><span>Xander Mayer</span><span>#178</span></span><span style="position:absolute;bottom:0;width:40px;height:2px;background:blue"></span></div>',
    ),
  },
  {
    rule: "clip.border",
    when: "the user card avatar ring is cut at the left of an unpadded trigger",
    defects: [23, 21],
    bad: documentOf(userCardRing("0")),
    good: documentOf(userCardRing("0 4px")),
  },
  {
    rule: "align.optical-center",
    when: "an avatar hangs low beside a name while one centred on a name and bar block is fine",
    defects: [22],
    bad: documentOf(
      '<div style="display:flex;align-items:flex-end;gap:8px;height:40px"><span data-slot="avatar" style="width:24px;height:24px;border-radius:50%;background:#ddd"></span><span style="line-height:40px">Xander Mayer</span></div>',
    ),
    good: documentOf(
      '<div style="display:flex;align-items:center;gap:8px;width:300px"><span data-slot="avatar" style="width:24px;height:24px;border-radius:50%;background:#ddd"></span><div style="flex:1"><div>Xander Mayer</div><div style="height:6px;margin-top:6px;background:#3355ff"></div></div></div>',
    ),
  },
  {
    rule: "align.optical-center",
    when: "the title count badge sits below the cap-height centre",
    defects: [22, 19],
    bad: documentOf(titleWithBadge("align-items:flex-end")),
    good: documentOf(titleWithBadge("align-items:center")),
  },
  {
    rule: "align.optical-center",
    when: "the object tile next to a title hangs low",
    defects: [22],
    bad: documentOf(titleWithTile("align-items:flex-end")),
    good: documentOf(titleWithTile("align-items:center")),
  },
  {
    rule: "align.optical-center",
    when: "a button icon is pushed below its label",
    defects: [22],
    bad: documentOf(
      `<button style="display:inline-flex;align-items:center;gap:6px">${icon(SVG_PATH_A, 16).replace("<svg ", '<svg style="margin-top:6px" ')}Export</button>`,
    ),
    good: documentOf(
      `<button style="display:inline-flex;align-items:center;gap:6px">${icon(SVG_PATH_A, 16)}Export</button>`,
    ),
  },
  {
    rule: "align.optical-center",
    when: "an avatar is top-aligned against a taller name line",
    defects: [22],
    bad: documentOf(
      '<div style="display:flex;align-items:flex-start;gap:8px;line-height:32px"><span data-slot="avatar" style="width:20px;height:20px;border-radius:50%;background:#ddd"></span><span>Amara Okafor</span></div>',
    ),
    good: documentOf(
      '<div style="display:flex;align-items:center;gap:8px;line-height:32px"><span data-slot="avatar" style="width:20px;height:20px;border-radius:50%;background:#ddd"></span><span>Amara Okafor</span></div>',
    ),
  },
  {
    rule: "inset.align",
    when: "the first table on the page sits in the header row instead of a side card",
    defects: [2],
    bad: documentOf(header(titleRow(30))),
    good: documentOf(
      `<main style="display:block;padding:16px 24px">${titleRow(0).replace("padding-inline-start:24px", "")}<div style="display:grid;grid-template-columns:1fr 300px;gap:12px"><div data-slot="card" style="${CARD};height:80px"></div><div data-slot="card" style="${CARD};padding:16px">${table(HEAD, rows(2))}</div></div></main>`,
    ),
  },
  {
    rule: "inset.align",
    when: "a table that is a dashboard widget sits in a later column",
    defects: [2],
    bad: documentOf(header(titleRow(30))),
    good: documentOf(
      `<main style="display:block;padding:16px 24px">${titleRow(0).replace("padding-inline-start:24px", "")}<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><div data-slot="dashboard-cell" style="height:80px"></div><div data-slot="dashboard-cell">${table(HEAD, rows(2))}</div></div></main>`,
    ),
  },
  {
    rule: "inset.align",
    when: "a scrolling list pane with a divider on its end starts at the page edge",
    defects: [2],
    bad: documentOf(
      '<main style="display:block;width:900px"><div data-slot="toolbar" style="display:flex;padding:0 16px;height:40px;align-items:center"><button>Filter</button></div><section style="display:flex;height:300px"><div style="width:300px;border-inline-end:1px solid #ddd;overflow-y:auto;padding:6px 0"><div style="padding:8px 0">Elsa Berg moved a task</div></div><div style="flex:1;padding:16px">Reading</div></section></main>',
    ),
    good: documentOf(
      '<main style="display:block;width:900px"><div data-slot="toolbar" style="display:flex;padding:0 16px;height:40px;align-items:center"><button>Filter</button></div><section style="display:flex;height:300px"><div style="width:300px;border-inline-end:1px solid #ddd;overflow-y:auto;padding:6px"><div style="padding:8px 10px">Elsa Berg moved a task</div></div><div style="flex:1;padding:16px">Reading</div></section></main>',
    ),
  },
  {
    rule: "inset.align",
    when: "a sticky label column starts at the page edge with a fill that differs from the page",
    defects: [2],
    bad: documentOf(
      '<main style="display:block;width:900px;background:#fff"><div data-slot="toolbar" style="display:flex;padding:0 16px;height:40px;align-items:center"><button>Filter</button></div><section style="display:flex"><div style="position:sticky;left:0;width:240px;padding:8px 16px;background:#eee">Course builder</div><div style="flex:1">Bar</div></section></main>',
    ),
    good: documentOf(
      '<main style="display:block;width:900px;background:#fff"><div data-slot="toolbar" style="display:flex;padding:0 16px;height:40px;align-items:center"><button>Filter</button></div><section style="display:flex"><div style="position:sticky;left:0;width:240px;padding:8px 16px;background:#fff">Course builder</div><div style="flex:1">Bar</div></section></main>',
    ),
  },
  {
    rule: "inset.align",
    when: "a callout card section starts right of the title",
    defects: [2],
    bad: documentOf(
      `<main style="display:block;width:700px;padding:16px"><h1 style="margin:0;font-size:20px">Orbit floor lamp</h1><section style="margin-inline-start:16px;${CARD};padding:12px"><h2 style="margin:0;font-size:14px">Review waits</h2><p style="margin:0">Pending</p></section></main>`,
    ),
    good: documentOf(
      `<main style="display:block;width:700px;padding:16px"><h1 style="margin:0;font-size:20px">Orbit floor lamp</h1><section style="${CARD};padding:12px"><h2 style="margin:0;font-size:14px">Review waits</h2><p style="margin:0">Pending</p></section></main>`,
    ),
  },
  {
    rule: "inset.align",
    when: "a sideways scroller is scrolled past the start of its painted header",
    defects: [2],
    bad: documentOf(
      '<main style="display:block;width:900px;background:#fff"><div data-slot="toolbar" style="display:flex;padding:0 16px;height:40px;align-items:center"><button>Filter</button></div><section><div data-scroll="sideways" style="overflow-x:auto"><div style="width:1600px;height:40px;background:#eee;border-bottom:1px solid #ddd">12 AM</div></div></section></main>',
    ),
    good: documentOf(
      '<main style="display:block;width:900px;background:#fff"><div data-slot="toolbar" style="display:flex;padding:0 16px;height:40px;align-items:center"><button>Filter</button></div><section style="padding-inline-start:16px"><div data-scroll="sideways" style="overflow-x:auto"><div style="width:1600px;height:40px;margin-inline-start:-300px;background:#eee;border-bottom:1px solid #ddd">12 AM</div></div></section></main>',
    ),
  },
  {
    rule: "inset.align",
    when: "a scrolled day cell passes under the sticky label column of a sideways scroller",
    defects: [2],
    bad: documentOf(
      '<main style="display:block;width:900px;background:#fff"><div data-slot="toolbar" style="display:flex;padding:0 16px;height:40px;align-items:center"><button>Filter</button></div><section><div data-scroll="sideways" style="overflow-x:auto"><div style="display:flex;width:600px"><span style="width:240px;padding:8px 16px">Projects</span><div style="flex:none;width:500px;height:36px;margin-inline-start:-230px;background:#eee;border-left:1px solid #ddd">1</div></div></div></section></main>',
    ),
    good: documentOf(
      '<main style="display:block;width:900px;background:#fff"><div data-slot="toolbar" style="display:flex;padding:0 16px;height:40px;align-items:center"><button>Filter</button></div><section><div data-scroll="sideways" style="overflow-x:auto"><div style="display:flex;width:600px"><span style="position:sticky;left:0;z-index:1;width:240px;padding:8px 16px;background:#fff">Projects</span><div style="flex:none;width:500px;height:36px;margin-inline-start:-230px;background:#eee;border-left:1px solid #ddd">1</div></div></div></section></main>',
    ),
  },
  {
    rule: "inset.align",
    when: "a tab strip scrolled to its selected tab starts off the title inset",
    defects: [2],
    bad: documentOf(scrolledTabs(64, NEAR_TABS, 30)),
    good: documentOf(scrolledTabs(16, NEAR_TABS, 30)),
  },
  {
    rule: "inset.align",
    when: "a tab strip scrolled to a far selected tab hides its first tabs off screen",
    defects: [2],
    bad: documentOf(scrolledTabs(64, FAR_TABS, 142)),
    good: documentOf(scrolledTabs(16, FAR_TABS, 142)),
  },
  {
    rule: "inset.align",
    when: "a selected list option paints its highlight around text that lines up",
    defects: [2],
    bad: documentOf(
      '<main style="display:block;width:900px;background:#fff"><div data-slot="toolbar" style="display:flex;padding:0 16px;height:40px;align-items:center"><button>Filter</button></div><section style="padding:6px"><div style="position:sticky;top:0;background:#fff;padding:4px 0">Today</div><div role="option" aria-selected="true" style="background:#eee;padding:8px 0">Elsa Berg moved a task</div></section></main>',
    ),
    good: documentOf(
      '<main style="display:block;width:900px;background:#fff"><div data-slot="toolbar" style="display:flex;padding:0 16px;height:40px;align-items:center"><button>Filter</button></div><section style="padding:6px"><div style="position:sticky;top:0;background:#fff;padding:4px 10px">Today</div><div role="option" aria-selected="true" style="background:#eee;padding:8px 10px">Elsa Berg moved a task</div></section></main>',
    ),
  },
  {
    rule: "inset.align",
    when: "a profile title sits beside an avatar in a row that lines up with the tabs",
    defects: [2],
    bad: documentOf(
      '<main style="display:block;padding:16px 24px"><div style="display:flex;flex-direction:column;padding-inline-start:40px"><h1 style="margin:0;font-size:20px">Amara Okafor</h1><p style="margin:0">amara@example.com</p></div><div role="tablist" style="display:flex;gap:16px"><button role="tab">Overview</button><button role="tab">Orders</button></div></main>',
    ),
    good: documentOf(
      '<main style="display:block;padding:16px 24px"><div style="display:flex;align-items:center;gap:16px"><span data-slot="avatar" style="width:48px;height:48px;border-radius:50%;background:#ddd"></span><div style="display:flex;flex-direction:column"><h1 style="margin:0;font-size:20px">Amara Okafor</h1><p style="margin:0">amara@example.com</p></div></div><div role="tablist" style="display:flex;gap:16px"><button role="tab">Overview</button><button role="tab">Orders</button></div></main>',
    ),
  },
  {
    rule: "baseline.group",
    when: "a delta pill shares the text baseline but its box hangs below and the caption floats",
    defects: [24, 18],
    bad: documentOf(
      '<div data-baseline-group style="display:flex;align-items:baseline;gap:8px"><span style="font-size:28px;line-height:28px">$12,400</span><span style="font-size:12px;line-height:20px;padding:0 6px;border-radius:999px;background:#e6f6ea">+4.2%</span><span style="font-size:12px;line-height:16px;align-self:flex-start">vs last month</span></div>',
    ),
    good: documentOf(
      '<div data-baseline-group data-align="baseline"><span style="font-size:28px;line-height:36px">$12,400</span> <span style="display:inline-block;overflow:hidden;font-size:12px;line-height:20px;padding:0 6px;border-radius:999px;background:#e6f6ea">+4.2%</span> <span style="font-size:12px">vs last month</span></div>',
    ),
  },
  {
    rule: "baseline.group",
    when: "a shadow-DOM hero number has a delta pill hanging below it",
    defects: [24],
    bad: documentOf(
      `<div style="display:flex;align-items:baseline;gap:8px"><hero-number style="display:block;font-size:36px;line-height:56px"></hero-number><span style="font-size:11px;line-height:18px;padding:0 6px;border-radius:999px;background:#e6f6ea">+98%</span><span style="font-size:12px;line-height:16px">vs $112,126 previous period</span></div>${HERO_NUMBER}`,
    ),
    good: documentOf(
      `<div data-baseline-group data-align="baseline"><hero-number style="display:inline;font-size:36px;line-height:56px"></hero-number> <span style="display:inline-block;overflow:hidden;font-size:11px;line-height:18px;padding:0 6px;border-radius:999px;background:#e6f6ea">+98%</span> <span style="font-size:12px;line-height:16px">vs $112,126 previous period</span></div>${HERO_NUMBER}`,
    ),
  },
  {
    rule: "title.count",
    when: "the title count is a small grey number",
    defects: [19],
    bad: documentOf(
      '<main><div style="display:flex;align-items:baseline;gap:8px"><h1 style="margin:0;font-size:20px">Orders</h1><span style="font-size:11px;color:#888">1,284</span></div></main>',
    ),
    good: documentOf(
      '<main><div style="display:flex;align-items:baseline;gap:8px"><h1 style="margin:0;font-size:20px">Orders</h1><span style="font-size:12px;padding:0 6px;border-radius:999px;background:#eef">1,284</span></div></main>',
    ),
  },
  {
    rule: "title.count",
    when: "a small grey count follows a title that is itself an amount",
    defects: [19],
    bad: documentOf(
      '<main><div style="display:flex;align-items:baseline;gap:8px"><h1 style="margin:0;font-size:20px"><data value="553.58">$553.58</data></h1><span style="font-size:11px;color:#888">3</span></div></main>',
    ),
    good: documentOf(
      '<main><div style="display:flex;align-items:baseline;gap:8px"><h1 style="margin:0;font-size:20px"><data value="553.58">$553<span style="color:#888">.58</span></data></h1></div></main>',
    ),
  },
  {
    rule: "count.bare",
    when: "a view tab count is bare text beside its label",
    defects: [1, 19],
    bad: documentOf(
      '<nav aria-label="Views"><a href="#a" data-slot="view-tab" style="display:inline-flex;gap:6px;font-size:13px">Pending<span style="font-size:12px;color:#888">29</span></a></nav>',
    ),
    good: documentOf(
      '<nav aria-label="Views"><a href="#a" data-slot="view-tab" style="display:inline-flex;gap:6px;font-size:13px">Pending<span style="font-size:11px;padding:0 5px;border-radius:5px;background:#eee">29</span></a></nav>',
    ),
  },
  {
    rule: "scale.control",
    when: "a button is 40px high",
    defects: [],
    bad: documentOf('<button style="height:40px">Save</button>'),
    good: documentOf('<button style="height:30px">Save</button>'),
  },
  {
    rule: "scale.control",
    when: "a button outgrows the 40px touch height on a touch screen",
    defects: [],
    view: { width: 390, height: 844, touch: true },
    bad: documentOf('<button style="height:52px">Save</button>'),
    good: documentOf('<button style="height:40px">Save</button>'),
  },
  {
    rule: "scale.control",
    when: "a one-line account button is 44px high, unlike a two-line name and email block",
    defects: [11],
    bad: documentOf(userCard(44, "<span>Amara Okafor</span>")),
    good: documentOf(userCard(44, "<span>Amara Okafor</span><span>amara@example.com</span>")),
  },
  {
    rule: "scale.control",
    when: "a two-line name and email block is taller than two lines need",
    defects: [11],
    bad: documentOf(userCard(64, "<span>Amara Okafor</span><span>amara@example.com</span>")),
    good: documentOf(userCard(44, "<span>Amara Okafor</span><span>amara@example.com</span>")),
  },
  {
    rule: "scale.control",
    when: "a 24px button stands alone instead of filling a 28px segmented control",
    defects: [],
    bad: documentOf('<button style="height:24px;background:#eee;border:0">Table</button>'),
    good: documentOf(
      '<div data-slot="toggle-group" style="display:flex;height:28px;padding:1px 2px;border:1px solid #ccc;box-sizing:border-box"><button data-slot="toggle-group-item" style="height:24px;background:#eee;border:0">Table</button></div>',
    ),
  },
  {
    rule: "scale.control",
    when: "a tall resize rail is painted like a control",
    defects: [],
    bad: documentOf(
      '<button aria-label="Toggle sidebar" style="height:600px;width:16px"></button>',
    ),
    good: documentOf(
      '<button aria-label="Toggle sidebar" style="height:600px;width:16px;border:0;background:none"></button>',
    ),
  },
  {
    rule: "scale.icon",
    when: "a nav link icon is 12px",
    defects: [],
    bad: documentOf(`<nav><a href="#s" aria-label="Store">${icon(SVG_PATH_A, 12)}</a></nav>`),
    good: documentOf(
      `<nav><ol><li role="presentation" aria-hidden="true">${icon(SVG_PATH_A, 12)}</li></ol></nav>`,
    ),
  },
  {
    rule: "baseline.group",
    when: "a value and delta are centred next to a monogram tile",
    defects: [18],
    bad: documentOf(
      '<div style="display:flex;align-items:center;gap:8px"><span style="font-size:28px;line-height:36px">$12,400</span><span style="font-size:12px;line-height:20px">+4.2%</span></div>',
    ),
    good: documentOf(
      '<div style="display:flex;align-items:center;gap:8px"><span style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;background:#eef;font-size:11px">LS</span><span style="display:flex;flex-direction:column"><span>Lumen Store</span><span style="font-size:12px">Admin</span></span></div>',
    ),
  },
  {
    rule: "inset.align",
    when: "a related table inside a reading pane's side panel is taken for the page column",
    defects: [2],
    bad: documentOf(
      '<main style="display:block;width:900px"><div data-slot="toolbar" style="display:flex;padding:0 16px;height:40px;align-items:center"><button>Filter</button></div><section style="display:flex"><div style="width:300px;padding:8px 16px">Congestion near Munich</div><div style="flex:1;padding:16px"><table style="width:100%;border-collapse:collapse"><thead><tr><th style="text-align:start">Stop</th></tr></thead><tbody><tr><td>Munich</td></tr></tbody></table></div></section></main>',
    ),
    good: documentOf(
      '<main style="display:block;width:900px"><div data-slot="toolbar" style="display:flex;padding:0 16px;height:40px;align-items:center"><button>Filter</button></div><section style="display:flex"><div style="width:300px;padding:8px 16px">Congestion near Munich</div><aside style="flex:1;padding:16px"><table style="width:100%;border-collapse:collapse"><thead><tr><th style="text-align:start">Stop</th></tr></thead><tbody><tr><td>Munich</td></tr></tbody></table></aside></section></main>',
    ),
  },
  {
    rule: "clip.border",
    when: "a form section's bottom border is cut by its scrolling panel",
    defects: [21],
    bad: documentOf(
      '<div style="height:100px;overflow:hidden"><section style="height:102px;border-bottom:1px solid #ddd">Numbers</section></div>',
    ),
    good: documentOf(
      '<div style="height:100px;overflow:hidden"><section style="height:102px;border-top:1px solid #ddd">Numbers</section></div>',
    ),
  },
  {
    rule: "overflow.text",
    when: "a long note is cut after two lines without an ellipsis",
    defects: [],
    bad: documentOf(
      '<p style="width:160px;height:40px;line-height:20px;overflow:hidden;margin:0">Added the screenshots from the review. Keyboard navigation works now and nothing else is left.</p>',
    ),
    good: documentOf(
      '<p style="width:160px;line-height:20px;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;margin:0">Added the screenshots from the review. Keyboard navigation works now and nothing else is left.</p>',
    ),
  },
  {
    rule: "inset.align",
    when: "a toolbar inside a form field is taken for the page toolbar",
    defects: [2],
    bad: documentOf(
      '<main style="display:block;padding:16px 24px"><div data-slot="toolbar" style="display:flex;padding-inline-start:270px;height:40px;align-items:center"><button>Bold</button></div><footer style="display:flex;padding:8px 0"><button>Delete</button></footer></main>',
    ),
    good: documentOf(
      '<main style="display:block;padding:16px 24px"><form><div style="padding-inline-start:270px"><div data-slot="toolbar" style="display:flex;height:40px;align-items:center"><button>Bold</button></div></div><footer style="display:flex;padding:8px 0"><button>Delete</button></footer></form></main>',
    ),
  },
  {
    rule: "inset.align",
    when: "a document title sits beside its hero image",
    defects: [2],
    bad: documentOf(
      '<main style="display:block;padding:16px 24px"><div style="display:flex;gap:24px"><div style="width:300px"></div><div style="display:flex;align-items:center;gap:8px"><h1 style="margin:0;font-size:20px">Desk lamp</h1></div></div><table style="width:100%;border-collapse:collapse"><thead><tr><th style="text-align:start;padding:0">Name</th></tr></thead><tbody><tr><td style="padding:0">Lamp</td></tr></tbody></table></main>',
    ),
    good: documentOf(
      '<main style="display:block;padding:16px 24px"><div style="display:flex;gap:24px"><img alt="Desk lamp" style="width:300px;height:200px;background:#eee;border:1px solid #ddd" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="><div style="display:flex;align-items:center;gap:8px;align-self:flex-start"><h1 style="margin:0;font-size:20px">Desk lamp</h1></div></div><table style="width:100%;border-collapse:collapse"><thead><tr><th style="text-align:start;padding:0">Name</th></tr></thead><tbody><tr><td style="padding:0">Lamp</td></tr></tbody></table></main>',
    ),
  },
  {
    rule: "inset.align",
    when: "the title tile starts right of the breadcrumbs",
    defects: [2],
    bad: documentOf(header(titleRow(30))),
    good: documentOf(header(titleRow(24))),
  },
  {
    rule: "scale.icon",
    when: "a button icon is 12px while only chevrons, sort arrows and tree toggles are",
    defects: [],
    bad: documentOf(`<button aria-label="Open">${icon(SVG_PATH_A, 12)}</button>`),
    good: documentOf(
      `<button aria-label="Open">${icon(SVG_PATH_A, 12).replace("<svg", '<svg data-slot="chevron"')}${icon(SVG_PATH_B, 12).replace("<svg", '<svg data-slot="sort-arrow"')}${icon(SVG_PATH_C, 12).replace("<svg", '<svg data-slot="tree-toggle"')}</button>`,
    ),
  },
  {
    rule: "scale.icon",
    when: "a chevron is 10px",
    defects: [],
    bad: documentOf(
      `<button aria-label="Open">${icon(SVG_PATH_A, 10).replace("<svg", '<svg data-slot="chevron"')}</button>`,
    ),
    good: documentOf(
      `<button aria-label="Open">${icon(SVG_PATH_A, 12).replace("<svg", '<svg data-slot="chevron"')}</button>`,
    ),
  },
  {
    rule: "scale.icon",
    when: "a button icon is 20px",
    defects: [],
    bad: documentOf(`<button aria-label="Add">${icon(SVG_PATH_A, 20)}</button>`),
    good: documentOf(`<button aria-label="Add">${icon(SVG_PATH_A, 16)}</button>`),
  },
  {
    rule: "scale.icon",
    when: "a spinning button icon is 20px",
    defects: [],
    bad: documentOf(
      `<button aria-label="Loading" style="display:flex">${icon(SVG_PATH_A, 20).replace("<svg", '<svg style="transform:rotate(45deg)"')}</button>`,
    ),
    good: documentOf(
      `<button aria-label="Loading" style="display:flex">${icon(SVG_PATH_A, 16).replace("<svg", '<svg style="transform:rotate(45deg)"')}</button>`,
    ),
  },
  {
    rule: "scale.card-padding",
    when: "a card is padded by 24px",
    defects: [],
    bad: documentOf(
      `<div data-slot="card" style="${CARD};width:300px;padding:24px"><div>Revenue</div><div>$12,400</div></div>`,
    ),
    good: documentOf(
      `<div data-slot="card" style="${CARD};width:300px;padding:16px"><div>Revenue</div><div>$12,400</div></div>`,
    ),
  },
  {
    rule: "scale.card-padding",
    when: "a card with a scrolling checklist is padded by 4px",
    defects: [],
    bad: documentOf(
      `<div data-slot="card" style="${CARD};width:300px;padding:4px"><div>Evidence</div><div style="height:120px;overflow-y:auto">${"<div>Handbook page 2</div>".repeat(40)}</div></div>`,
    ),
    good: documentOf(
      `<div data-slot="card" style="${CARD};width:300px;padding:12px"><div>Evidence</div><div style="height:120px;overflow-y:auto">${"<div>Handbook page 2</div>".repeat(40)}</div></div>`,
    ),
  },
  {
    rule: "scale.card-padding",
    when: "a card opens with a bordered field whose text sits further in",
    defects: [],
    bad: documentOf(
      `<div data-slot="card" style="${CARD};width:300px;padding:24px"><div data-slot="input-group" style="border:1px solid #ccc;border-radius:6px;padding:0 8px;height:28px;display:flex"><input value="Caucasus" style="border:0;outline:0;flex:1;min-width:0;padding:0"></div></div>`,
    ),
    good: documentOf(
      `<div data-slot="card" style="${CARD};width:300px;padding:13px"><div data-slot="input-group" style="border:1px solid #ccc;border-radius:6px;padding:0 8px;height:28px;display:flex"><input value="Caucasus" style="border:0;outline:0;flex:1;min-width:0;padding:0"></div></div>`,
    ),
  },
  {
    rule: "scale.card-padding",
    when: "a card opens with a field shell whose input sits further in",
    defects: [],
    bad: documentOf(
      `<div data-slot="card" style="${CARD};width:300px;padding:24px"><div data-slot="field-shell" style="border:1px solid #ccc;border-radius:6px;padding:0 8px;height:28px;display:flex"><input value="Caucasus" style="border:0;outline:0;flex:1;min-width:0;padding:0"></div></div>`,
    ),
    good: documentOf(
      `<div data-slot="card" style="${CARD};width:300px;padding:13px"><div data-slot="field-shell" style="border:1px solid #ccc;border-radius:6px;padding:0 8px;height:28px;display:flex"><input value="Caucasus" style="border:0;outline:0;flex:1;min-width:0;padding:0"></div></div>`,
    ),
  },
  {
    rule: "scale.card-padding",
    when: "an empty state draws a frame around a 24px inset",
    defects: [],
    bad: documentOf(
      `<div data-slot="empty" style="border:1px dashed #ccc;border-radius:12px;width:600px;padding:24px;display:flex;flex-direction:column;align-items:center"><div>No records yet</div><div>Records you create appear here.</div></div>`,
    ),
    good: documentOf(
      `<div data-slot="empty" style="border-radius:12px;width:600px;padding:24px;display:flex;flex-direction:column;align-items:center"><div>No records yet</div><div>Records you create appear here.</div></div>`,
    ),
  },
  {
    rule: "scale.title",
    when: "a list page title is 28px",
    defects: [1],
    bad: documentOf('<main><h1 style="font-size:28px">Orders</h1></main>'),
    good: documentOf('<main><h1 style="font-size:20px">Orders</h1></main>'),
    view: { pageKind: "list" },
  },
  {
    rule: "scale.number",
    when: "a KPI value is 34px outside a hero",
    defects: [14],
    bad: documentOf(
      `<div data-slot="card" style="${CARD};padding:16px"><div style="font-size:34px;line-height:40px">$12,400</div></div>`,
    ),
    good: documentOf(
      `<div data-slot="card" style="${CARD};padding:16px"><div data-hero style="font-size:34px;line-height:40px">$12,400</div></div>`,
    ),
    view: { pageKind: "dashboard" },
  },
  {
    rule: "title.count",
    when: "a digit-wheel count sits in a plain wrapper instead of a badge wrapper",
    defects: [19],
    bad: documentOf(
      `<main><div style="display:flex;align-items:center;gap:8px"><h1 style="margin:0;font-size:20px">Products</h1><span style="font-size:12px"><hero-number></hero-number></span></div></main>${HERO_NUMBER}`,
    ),
    good: documentOf(
      `<main><div style="display:flex;align-items:center;gap:8px"><h1 style="margin:0;font-size:20px">Products</h1><span style="font-size:12px;padding:0 6px;border-radius:999px;background:#eef"><hero-number></hero-number></span></div></main>${HERO_NUMBER}`,
    ),
  },
  {
    rule: "scale.number",
    when: "a shadow-DOM digit-wheel value is 36px outside a hero",
    defects: [14, 24],
    bad: documentOf(
      `<div data-slot="card" style="${CARD};padding:16px"><hero-number style="display:block;font-size:36px;line-height:44px"></hero-number></div>${HERO_NUMBER}`,
    ),
    good: documentOf(
      `<div data-slot="card" style="${CARD};padding:16px"><hero-number data-hero style="display:block;font-size:36px;line-height:44px"></hero-number></div>${HERO_NUMBER}`,
    ),
    view: { pageKind: "dashboard" },
  },
  {
    rule: "scale.tab",
    when: "a tab label is 16px",
    defects: [1],
    bad: documentOf(
      '<div role="tablist"><button role="tab" aria-selected="true" style="font-size:16px">All</button></div>',
    ),
    good: documentOf(
      '<div role="tablist"><button role="tab" aria-selected="true" style="font-size:13px">All</button></div>',
    ),
  },
  {
    rule: "scroll.page",
    when: "the document is taller than the viewport",
    defects: [5],
    bad: documentOf('<main style="display:block;height:2000px">Tall</main>'),
    good: documentOf('<main style="display:block;height:100vh;overflow:hidden">Fits</main>'),
  },
  {
    rule: "scroll.page",
    when: "the page scrolls sideways on a phone",
    defects: [],
    bad: documentOf('<main style="display:block;width:600px">Wide</main>'),
    good: documentOf('<main style="display:block;width:100%">Fits</main>'),
    view: { width: 390, height: 844 },
  },
  {
    rule: "overflow.dialog",
    when: "a tall dialog extends past the top and bottom of the viewport",
    defects: [],
    bad: documentOf(
      '<main style="display:block;height:100vh;overflow:hidden">Page</main><div role="dialog" aria-label="Edit product" style="position:fixed;top:50%;left:50%;width:480px;transform:translate(-50%,-50%);padding:16px;background:#fff"><h2>Edit product</h2><div style="height:1000px">Fields</div><button>Save</button></div>',
    ),
    good: documentOf(
      '<main style="display:block;height:100vh;overflow:hidden">Page</main><div role="dialog" aria-label="Edit product" style="position:fixed;top:50%;left:50%;width:480px;max-height:calc(100dvh - 32px);overflow-y:auto;transform:translate(-50%,-50%);padding:16px;background:#fff"><h2>Edit product</h2><div style="height:1000px">Fields</div><button>Save</button></div>',
    ),
    view: { width: 1440, height: 900 },
  },
  {
    rule: "scroll.list",
    when: "list rows are cut off and the body cannot scroll",
    defects: [5],
    bad: scrollFixture("flex:1;overflow:hidden", "position:sticky;top:0;background:#fff"),
    good: scrollFixture("flex:1;overflow:auto", "position:sticky;top:0;background:#fff"),
  },
  {
    rule: "scroll.list",
    when: "the header scrolls away with the rows",
    defects: [5],
    bad: scrollFixture("flex:1;overflow:auto", ""),
    good: scrollFixture("flex:1;overflow:auto", "position:sticky;top:0;background:#fff"),
  },
  {
    rule: "scroll.list",
    when: "an open select lays its click-away layer over the whole list",
    defects: [5],
    bad: scrollFixture("flex:1;overflow:hidden", "position:sticky;top:0;background:#fff"),
    good: scrollFixture("flex:1;overflow:auto", "position:sticky;top:0;background:#fff").replace(
      "</body>",
      '<div role="presentation" style="position:fixed;inset:0;z-index:50"></div><div role="listbox" aria-label="Role" style="position:fixed;top:40px;left:200px;width:120px;z-index:51;background:#fff;border:1px solid #ddd"><div role="option">Viewer</div></div></body>',
    ),
  },
  {
    rule: "scroll.list",
    when: "a clipped card list sits below the fold of a scrolling phone page",
    defects: [5],
    bad: documentOf(belowTheFold("height:300px;overflow:hidden")),
    good: documentOf(belowTheFold("height:300px;overflow:auto")),
    view: { width: 390, height: 844 },
  },
  {
    rule: "scroll.list",
    when: "a short card table sits above more content in a scrolling panel",
    defects: [5],
    bad: documentOf(shortTableInPanel("overflow:hidden")),
    good: documentOf(shortTableInPanel("overflow:auto")),
    view: { width: 390, height: 844 },
  },
  {
    rule: "inset.align",
    when: "the title starts 4px right of the breadcrumbs and first column",
    defects: [2],
    bad: documentOf(
      header(
        '<nav aria-label="Breadcrumb" style="padding-inline-start:24px">Store</nav><h1 style="margin:8px 0;padding-inline-start:28px;font-size:20px">Orders</h1>',
      ),
    ),
    good: documentOf(
      header(
        '<nav aria-label="Breadcrumb" style="padding-inline-start:24px">Store</nav><h1 style="margin:8px 0;padding-inline-start:24px;font-size:20px">Orders</h1>',
      ),
    ),
  },
  {
    rule: "table.vertical-dividers",
    when: "header cells have vertical borders",
    defects: [6],
    bad: documentOf(table(HEAD, rows(3)), "th{border-right:1px solid #ccc}"),
    good: documentOf(table(HEAD, rows(3))),
  },
  {
    rule: "table.separators",
    when: "the header separator differs from the row separators",
    defects: [6],
    bad: documentOf(
      table(HEAD, rows(3)),
      "th{border-bottom:2px solid #000}td{border-bottom:1px solid #ddd}",
    ),
    good: documentOf(
      table(HEAD, rows(3)),
      "th{border-bottom:1px solid #ddd}td{border-bottom:1px solid #ddd}",
    ),
  },
  {
    rule: "table.separators",
    when: "the header underline is fainter than the row separators",
    defects: [6],
    bad: separatorTable("#e8e8e8", "#cccccc"),
    good: separatorTable("#cccccc", "#e8e8e8"),
  },
  {
    rule: "table.separators",
    when: "the header underline is far darker than one step above the row separators",
    defects: [6],
    bad: separatorTable("#000000", "#dddddd"),
    good: separatorTable("#cccccc", "#e8e8e8"),
  },
  {
    rule: "table.vertical-dividers",
    when: "only the body cells draw vertical dividers",
    defects: [6],
    bad: gridTable("td{border-right:1px solid #ddd}"),
    good: gridTable("th,td{border-right:1px solid #ddd}"),
  },
  {
    rule: "tabs.indicator",
    when: "the underline is wider than the label, floats and is rounded",
    defects: [1],
    bad: documentOf(
      tabs(
        '<span style="position:absolute;left:0;right:0;bottom:4px;height:3px;border-radius:3px;background:#3355ff"></span>',
        "0 16px",
      ),
    ),
    good: documentOf(
      tabs(
        '<span style="position:absolute;left:0;right:0;bottom:0;height:2px;background:#3355ff"></span>',
        "0",
      ),
    ),
  },
  {
    rule: "tabs.count",
    when: "only the active tab count is a badge",
    defects: [1],
    bad: documentOf(countTabs('<span style="font-size:11px;color:#888">8</span>')),
    good: documentOf(
      countTabs(
        '<span style="font-size:12px;line-height:18px;padding:0 6px;border-radius:999px;background:#eee">8</span>',
      ),
    ),
  },
  {
    rule: "color.loud-fill",
    when: "a status strip is painted in loud brown and amber",
    defects: [3],
    bad: documentOf(strip("oklch(0.6 0.12 60)")),
    good: documentOf(strip("oklch(0.93 0.02 60)")),
  },
  {
    rule: "color.loud-fill",
    when: "a saturated color area is painted on a plain block instead of the picker's slider",
    defects: [3],
    bad: documentOf('<div style="width:240px;height:160px;background:oklch(0.63 0.26 29)"></div>'),
    good: documentOf(
      '<div role="slider" tabindex="0" aria-label="Color" aria-valuenow="50" style="width:240px;height:160px;background:oklch(0.63 0.26 29)"></div>',
    ),
  },
  {
    rule: "kpi.delta-polarity",
    when: "a positive delta is red",
    defects: [14],
    bad: documentOf('<span style="color:oklch(0.55 0.18 25)">+4.2%</span>'),
    good: documentOf('<span style="color:oklch(0.55 0.15 150)">+4.2%</span>'),
  },
  {
    rule: "kpi.delta-polarity",
    when: "a falling cost is green without an inverse polarity mark",
    defects: [14],
    bad: documentOf('<div><span style="color:oklch(0.55 0.15 150)">−3.1%</span></div>'),
    good: documentOf(
      '<div data-polarity="inverse"><span style="color:oklch(0.55 0.15 150)">−3.1%</span></div>',
    ),
  },
  {
    rule: "chart.series-contrast",
    when: "a series bar is near black on a dark card",
    defects: [98],
    bad: documentOf(
      `<div style="background:oklch(0.19 0 0);padding:16px"><div data-slot="chart"><svg width="240" height="120"><rect x="10" y="20" width="40" height="90" style="fill:oklch(0.34 0 0)"></rect><rect x="60" y="40" width="40" height="70" style="fill:oklch(0.72 0.14 150)"></rect><rect x="110" y="50" width="40" height="60" style="fill:oklch(0.72 0.14 40)"></rect></svg></div></div>`,
    ),
    good: documentOf(
      `<div style="background:oklch(0.19 0 0);padding:16px"><div data-slot="chart"><svg width="240" height="120"><rect x="10" y="20" width="40" height="90" style="fill:oklch(0.62 0 0)"></rect><rect x="60" y="40" width="40" height="70" style="fill:oklch(0.72 0.14 150)"></rect><rect x="110" y="50" width="40" height="60" style="fill:oklch(0.72 0.14 40)"></rect></svg></div></div>`,
    ),
  },
  {
    rule: "chart.series-contrast",
    when: "a legend dot fades into a light card",
    defects: [98],
    bad: documentOf(
      `<div style="background:#fff;padding:16px"><ul data-slot="chart-legend"><li><span aria-hidden data-slot="chart-swatch" style="display:inline-block;width:8px;height:8px;border-radius:50%;background:oklch(0.86 0 0)"></span>Done</li></ul></div>`,
    ),
    good: documentOf(
      `<div style="background:#fff;padding:16px"><ul data-slot="chart-legend"><li><span aria-hidden data-slot="chart-swatch" style="display:inline-block;width:8px;height:8px;border-radius:50%;background:oklch(0.6 0 0)"></span>Done</li></ul></div>`,
    ),
  },
  {
    rule: "chart.series-contrast",
    when: "a pale track sits under a strong bar",
    defects: [98],
    bad: documentOf(
      `<div style="background:#fff;padding:16px"><div data-slot="stacked-bar" style="display:flex;height:8px;width:200px"><span style="flex-grow:3;background:oklch(0.6 0.15 255)"></span><span style="flex-grow:1;background:oklch(0.92 0 0)"></span></div></div>`,
    ),
    good: documentOf(
      `<div style="background:#fff;padding:16px"><div data-chart="funnel"><svg width="240" height="60"><rect x="0" y="10" width="240" height="12" style="fill:oklch(0.96 0 0)"></rect><rect x="0" y="10" width="160" height="12" style="fill:oklch(0.6 0.15 255)"></rect><rect x="0" y="30" width="240" height="12" style="fill:oklch(0.96 0 0)"></rect><rect x="0" y="30" width="90" height="12" style="fill:oklch(0.6 0.15 255)"></rect></svg></div></div>`,
    ),
  },
  {
    rule: "cards.repeated-icon",
    when: "every KPI card shows the same icon",
    defects: [14],
    bad: documentOf(
      `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px">${kpiCard(SVG_PATH_A)}${kpiCard(SVG_PATH_A)}${kpiCard(SVG_PATH_A)}</div>`,
    ),
    good: documentOf(
      `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px">${kpiCard(SVG_PATH_A)}${kpiCard(SVG_PATH_B)}${kpiCard(SVG_PATH_C)}</div>`,
    ),
  },
  {
    rule: "cards.repeated-icon",
    when: "every card carries the same remove button",
    defects: [14],
    bad: documentOf(
      `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px">${kpiCard(SVG_PATH_A)}${kpiCard(SVG_PATH_A)}${kpiCard(SVG_PATH_A)}</div>`,
    ),
    good: documentOf(
      `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px">${[1, 2, 3].map(() => `<div data-slot="card" style="${CARD};padding:16px"><div>Revenue</div><button type="button" aria-label="Remove">${icon(SVG_PATH_A, 16)}</button></div>`).join("")}</div>`,
    ),
  },
  {
    rule: "content.dev-text",
    when: "an endpoint hint is shown to end users",
    defects: [13],
    bad: documentOf("<div>Needs an aggregate endpoint: GET /orders/aggregate?</div>"),
    good: documentOf(
      "<div data-dev-only>Needs an aggregate endpoint: GET /orders/aggregate?</div><div>Orders</div>",
    ),
  },
  {
    rule: "content.placeholder",
    when: "seed data uses lorem ipsum and honorifics",
    defects: [7],
    bad: documentOf(table(HEAD, "<tr><td>#1</td><td>Prof. Lorem Ipsum PhD</td><td>$1</td></tr>")),
    good: documentOf(table(HEAD, "<tr><td>#1</td><td>Amara Okafor</td><td>$1</td></tr>")),
  },
  {
    rule: "content.date-order",
    when: "an invoice is due before it was placed",
    defects: [7],
    bad: documentOf(
      "<dl><dt>Placed</dt><dd>Nov 12, 2026</dd><dt>Due</dt><dd>Nov 2, 2026</dd></dl>",
    ),
    good: documentOf(
      "<dl><dt>Placed</dt><dd>Nov 12, 2026</dd><dt>Due</dt><dd>Nov 22, 2026</dd></dl>",
    ),
  },
  {
    rule: "content.date-order",
    when: "a table row is due before it was placed",
    defects: [7],
    bad: documentOf(
      table(
        "<th>Invoice</th><th>Placed</th><th>Due</th>",
        "<tr><td>#1</td><td>2026-11-12</td><td>2026-11-02</td></tr>",
      ),
    ),
    good: documentOf(
      table(
        "<th>Invoice</th><th>Placed</th><th>Due</th>",
        "<tr><td>#1</td><td>2026-11-12</td><td>2026-11-22</td></tr>",
      ),
    ),
  },
  {
    rule: "content.config-setting",
    when: "density is offered as a user control",
    defects: [9],
    bad: documentOf("<button>Compact density</button>"),
    good: documentOf("<button>Export</button>"),
  },
  {
    rule: "data.flat-hierarchy",
    when: "a parent column flattens a tree",
    defects: [8],
    bad: documentOf(
      table(
        "<th>Name</th><th>Parent</th>",
        "<tr><td>Lighting</td><td>—</td></tr><tr><td>Desk lamps</td><td>Lighting</td></tr>",
      ),
    ),
    good: documentOf(
      '<table role="treegrid"><thead><tr><th>Name</th><th>Parent</th></tr></thead><tbody><tr aria-level="1"><td>Lighting</td><td>—</td></tr><tr aria-level="2"><td>Desk lamps</td><td>Lighting</td></tr></tbody></table>',
    ),
  },
  {
    rule: "structure.breadcrumbs",
    when: "a list page has no breadcrumbs",
    defects: [20],
    bad: documentOf("<main><h1>Orders</h1></main>"),
    good: documentOf(
      '<main><nav aria-label="Breadcrumb"><a href="#s">Store</a></nav><h1>Orders</h1></main>',
    ),
    view: { pageKind: "list" },
  },
  {
    rule: "structure.attribution",
    when: "no Admigo attribution is rendered",
    defects: [20],
    bad: documentOf("<main><h1>Orders</h1></main>"),
    good: documentOf('<main><h1>Orders</h1></main><a href="https://admigo.dev">Admigo</a>'),
  },
  {
    rule: "sidebar.rail-item",
    when: "a collapsed item is 40px",
    defects: [10],
    bad: documentOf(rail(railItem(icon(SVG_PATH_A, 16), "width:40px;height:40px"))),
    good: documentOf(rail(railItem(icon(SVG_PATH_A, 16)))),
    view: RAIL_VIEW,
  },
  {
    rule: "sidebar.rail-item",
    when: "a painted resize rail sits among the items",
    defects: [10],
    bad: documentOf(
      rail(
        railItem(icon(SVG_PATH_A, 16)) +
          '<button aria-label="Toggle sidebar" style="height:400px;width:16px"></button>',
      ),
    ),
    good: documentOf(
      rail(
        railItem(icon(SVG_PATH_A, 16)) +
          '<button aria-label="Toggle sidebar" style="height:400px;width:16px;border:0;background:none"></button>',
      ),
    ),
    view: RAIL_VIEW,
  },
  {
    rule: "sidebar.rail-gap",
    when: "collapsed items are 16px apart",
    defects: [10],
    bad: documentOf(rail(railItem(icon(SVG_PATH_A, 16)) + railItem(icon(SVG_PATH_B, 16)), 16)),
    good: documentOf(rail(railItem(icon(SVG_PATH_A, 16)) + railItem(icon(SVG_PATH_B, 16)), 4)),
    view: RAIL_VIEW,
  },
  {
    rule: "sidebar.rail-gap",
    when: "a gap opens between nav groups rather than above the pinned footer",
    defects: [10],
    bad: documentOf(railWithFooter(40, 4)),
    good: documentOf(railWithFooter(4, 400)),
    view: RAIL_VIEW,
  },
  {
    rule: "sidebar.rail-dot",
    when: "a collapsed view shows only its colour dot",
    defects: [10],
    bad: documentOf(
      rail(
        railItem('<span style="width:8px;height:8px;border-radius:50%;background:#3355ff"></span>'),
      ),
    ),
    good: documentOf(rail(railItem(icon(SVG_PATH_A, 16)))),
    view: RAIL_VIEW,
  },
  {
    rule: "sidebar.rail-loud",
    when: "the collapsed workspace tile is saturated",
    defects: [10],
    bad: documentOf(
      rail(
        railItem(
          '<span style="width:24px;height:24px;border-radius:6px;background:oklch(0.6 0.16 20)"></span>',
        ),
      ),
    ),
    good: documentOf(
      rail(
        railItem(
          '<span style="width:24px;height:24px;border-radius:6px;background:oklch(0.95 0.01 20)">L</span>',
        ),
      ),
    ),
    view: RAIL_VIEW,
  },
  {
    rule: "sidebar.user-card",
    when: "the user card shows only a name",
    defects: [11],
    bad: documentOf(
      '<div data-slot="sidebar" data-state="expanded"><div data-slot="sidebar-footer"><button style="height:auto;display:flex;gap:8px;align-items:center"><span data-slot="avatar" style="width:24px;height:24px;border-radius:50%;background:#ddd"></span><span>Admin</span></button></div></div>',
    ),
    good: documentOf(
      '<div data-slot="sidebar" data-state="expanded"><div data-slot="sidebar-footer"><button style="height:auto;display:flex;gap:8px;align-items:center"><span data-slot="avatar" style="width:24px;height:24px;border-radius:50%;background:#ddd"></span><span style="display:flex;flex-direction:column"><span>Amara Okafor</span><span>amara@lumen.store</span></span></button></div></div>',
    ),
  },

  {
    rule: "table.double-truncation",
    when: "a cell cuts both its value and its secondary line",
    defects: [106],
    bad: documentOf(
      pairCells("Linen throw pillow cover in oatmeal", "Large size with a hidden zip · Home decor"),
    ),
    good: documentOf(pairCells("Linen pillow", "Home")),
  },
  {
    rule: "table.truncated-cell",
    when: "a date time is ellipsised beside a wide name column",
    defects: [30, 6],
    bad: documentOf(
      grid([
        { label: "Name", width: 600, values: NAMES },
        { label: "Created", width: 120, values: DATETIMES },
      ]),
    ),
    good: documentOf(
      grid([
        { label: "Name", width: 400, values: NAMES },
        { label: "Created", width: 190, values: DATETIMES },
        spacer(130),
      ]),
    ),
  },
  {
    rule: "table.truncated-cell",
    when: "the only free room lies in a column that runs past the viewport",
    defects: [30, 45],
    bad: documentOf(
      grid([
        { label: "Name", width: 140, values: NAMES },
        { label: "Email", width: 120, values: EMAILS },
        spacer(400),
      ]),
    ),
    good: documentOf(
      grid([
        { label: "Name", width: 140, values: NAMES },
        { label: "Email", width: 120, values: EMAILS },
        spacer(4000),
      ]),
    ),
  },
  {
    rule: "table.truncated-cell",
    when: "an email is cut while a spacer column holds free room",
    defects: [30],
    bad: documentOf(
      grid([
        { label: "Name", width: 140, values: NAMES },
        { label: "Email", width: 120, values: EMAILS },
        spacer(400),
      ]),
    ),
    good: documentOf(
      grid([
        { label: "Name", width: 140, values: NAMES },
        { label: "Email", width: 220, values: EMAILS },
        spacer(300),
      ]),
    ),
  },
  {
    rule: "table.truncated-cell",
    when: "a model name with a year in it is cut while a spacer column holds free room",
    defects: [30],
    bad: documentOf(
      grid([
        { label: "Name", width: 140, values: NAMES },
        { label: "Model", width: 120, values: MODELS },
        spacer(400),
      ]),
    ),
    good: documentOf(
      grid([
        { label: "Name", width: 400, values: NAMES },
        { label: "Model", width: 120, values: MODELS },
      ]),
    ),
  },
  {
    rule: "table.truncated-cell",
    when: "a column drawn in a shadow root looks free while an email is cut",
    defects: [30],
    bad: documentOf(
      grid([
        { label: "Name", width: 140, values: NAMES },
        { label: "Email", width: 120, values: EMAILS },
        { label: "Count", width: 300, values: [shadowCount(40)] },
      ]),
    ),
    good: documentOf(
      grid([
        { label: "Name", width: 140, values: NAMES },
        { label: "Email", width: 120, values: EMAILS },
        { label: "Count", width: 300, values: [shadowCount(280)] },
      ]),
    ),
  },
  {
    rule: "table.truncated-cell",
    when: "an email is cut while a phone list column holds room beyond its content",
    defects: [30],
    bad: documentOf(
      grid([
        { label: "Name", width: 140, values: NAMES },
        { label: "Email", width: 120, values: EMAILS },
        { label: "Phones", width: 400, values: [phoneList()] },
      ]),
    ),
    good: documentOf(
      grid([
        { label: "Name", width: 140, values: NAMES },
        { label: "Email", width: 120, values: EMAILS },
        { label: "Phones", width: 222, values: [phoneList()] },
      ]),
    ),
  },
  {
    rule: "table.column-slack",
    when: "one relation column absorbs the slack of the table",
    defects: [30, 6],
    bad: documentOf(
      grid([
        { label: "Customer", width: 442, values: NAMES },
        { label: "Status", width: 110, values: ["Paid", "Pending"] },
        { label: "Placed", width: 176, values: DATETIMES },
      ]),
    ),
    good: documentOf(
      grid([
        { label: "Customer", width: 240, values: NAMES },
        { label: "Status", width: 220, values: ["Paid", "Pending"] },
        { label: "Placed", width: 268, values: DATETIMES },
      ]),
    ),
  },
  {
    rule: "table.column-slack",
    when: "a column that runs past the viewport is not measured as free width",
    defects: [30, 45],
    bad: documentOf(
      grid([
        { label: "Customer", width: 442, values: NAMES },
        { label: "Status", width: 110, values: ["Paid", "Pending"] },
        { label: "Placed", width: 176, values: DATETIMES },
      ]),
    ),
    good: documentOf(
      grid([
        spacer(900),
        { label: "Status", width: 110, values: ["Paid", "Pending"] },
        { label: "Placed", width: 176, values: DATETIMES },
        { label: "Customer", width: 442, values: NAMES },
      ]),
    ),
  },
  {
    rule: "table.column-slack",
    when: "the widest value sits far down a long page",
    defects: [30, 45],
    bad: documentOf(
      grid([
        { label: "Customer", width: 442, values: NAMES },
        { label: "Status", width: 110, values: ["Paid", "Pending"] },
        { label: "Placed", width: 176, values: DATETIMES },
      ]),
    ),
    good: documentOf(
      grid([
        {
          label: "Customer",
          width: 442,
          values: Array.from({ length: LONG_PAGE }, (_, row) =>
            row === LONG_PAGE - 1
              ? "Maximilian Alexander von Hohenstein-Wittgenberg, Head of Purchasing, Europe"
              : (NAMES[row % NAMES.length] ?? ""),
          ),
        },
        { label: "Status", width: 80, values: ["Paid", "Pending"] },
        { label: "Placed", width: 176, values: DATETIMES },
      ]),
    ),
  },
  {
    rule: "table.column-slack",
    when: "a short column at its spec minimum width is counted as free width",
    defects: [30, 45],
    bad: documentOf(
      grid([
        { label: "Customer", width: 160, values: NAMES },
        { label: "Due", width: 160, values: ["Nov 27", "Nov 30"] },
        { label: "Placed", width: 176, values: DATETIMES },
      ]),
    ),
    good: documentOf(
      grid([
        { label: "Customer", width: 160, values: NAMES },
        { label: "Due", width: 160, values: ["Nov 27", "Nov 30"], floor: true },
        { label: "Placed", width: 176, values: DATETIMES },
      ]),
    ),
  },
  {
    rule: "table.column-slack",
    when: "a name column below its cap takes the free width by design",
    defects: [30],
    bad: documentOf(
      grid([
        { label: "Customer", width: 230, values: NAMES },
        { label: "Status", width: 80, values: ["Paid", "Pending"] },
        { label: "Placed", width: 176, values: DATETIMES },
      ]),
    ),
    good: documentOf(
      grid([
        { label: "Customer", width: 230, values: NAMES, grows: true },
        { label: "Status", width: 80, values: ["Paid", "Pending"] },
        { label: "Placed", width: 176, values: DATETIMES },
      ]),
    ),
  },
  {
    rule: "table.column-slack",
    when: "a date column takes the free width of a two column table",
    defects: [30],
    bad: documentOf(
      grid([
        { label: "Name", width: 160, values: NAMES },
        { label: "Placed", width: 300, values: ["Nov 12", "Oct 3", "Sep 30"] },
      ]),
    ),
    good: documentOf(
      grid([
        { label: "Name", width: 260, values: NAMES },
        { label: "Placed", width: 200, values: ["Nov 12", "Oct 3", "Sep 30"] },
      ]),
    ),
  },
  {
    rule: "table.column-slack",
    when: "a full width input in a column is content, not an open cell editor",
    defects: [30],
    bad: documentOf(
      grid([
        { label: "Name", width: 160, values: NAMES },
        {
          label: "Email",
          width: 300,
          values: ['<input style="width:100%;box-sizing:border-box">', "ada@x.io", "bo@x.io"],
        },
        { label: "Phone", width: 300, values: ["+1 555", "+1 556", "+1 557"] },
      ]),
    ),
    good: documentOf(
      grid([
        { label: "Name", width: 160, values: NAMES },
        {
          label: "Email",
          width: 300,
          values: [
            '<div data-slot="inline-editor"><input style="width:100%;box-sizing:border-box"></div>',
            "ada@x.io",
            "bo@x.io",
          ],
        },
        { label: "Phone", width: 300, values: ["+1 555", "+1 556", "+1 557"] },
      ]),
    ),
  },
  {
    rule: "table.column-slack",
    when: "the last column's free width is not a reserved row actions spacer",
    defects: [6, 45],
    bad: documentOf(
      grid([
        { label: "Name", width: 160, values: NAMES },
        { label: "Placed", width: 300, values: ["Nov 12", "Oct 3", "Sep 30"] },
      ]),
    ),
    good: documentOf(
      grid([
        { label: "Name", width: 160, values: NAMES },
        {
          label: "Placed",
          width: 300,
          values: ["Nov 12", "Oct 3", "Sep 30"].map(
            (value) =>
              `${value}<span data-reserved style="display:inline-block;width:200px"></span>`,
          ),
        },
      ]),
    ),
  },
  {
    rule: "table.column-slack",
    when: "blank columns that share the free width evenly are counted by their header",
    defects: [30],
    bad: documentOf(
      grid([
        { label: "Plan", width: 500, values: NAMES },
        { label: "Price", width: 100, values: BLANKS },
        { label: "Seats", width: 100, values: BLANKS },
        { label: "State", width: 80, values: ["Off"] },
      ]),
    ),
    good: documentOf(
      grid([
        { label: "Plan", width: 280, values: NAMES },
        { label: "Price", width: 210, values: BLANKS },
        { label: "Seats", width: 210, values: BLANKS },
        { label: "State", width: 80, values: ["Off"] },
      ]),
    ),
  },
  {
    rule: "table.column-slack",
    when: "one column hoards the free width and every other column is blank",
    defects: [30],
    bad: documentOf(
      grid([
        { label: "Plan", width: 500, values: NAMES },
        { label: "Price", width: 100, values: BLANKS },
        { label: "Seats", width: 100, values: BLANKS },
      ]),
    ),
    good: documentOf(
      grid([
        { label: "Plan", width: 280, values: NAMES },
        { label: "Price", width: 210, values: BLANKS },
        { label: "Seats", width: 210, values: BLANKS },
      ]),
    ),
  },
  {
    rule: "table.cell-edge",
    when: "an embedded table pads its header but not its body",
    defects: [2, 40],
    bad: documentOf(
      grid([
        { label: "Order", width: 160, values: ["#1", "#2"], cell: "padding-inline-start:0" },
        { label: "Total", width: 160, values: ["$12.00"] },
      ]),
    ),
    good: documentOf(
      grid([
        { label: "Order", width: 160, values: ["#1", "#2"] },
        { label: "Total", width: 160, values: ["$12.00"] },
      ]),
    ),
  },
  {
    rule: "table.cell-edge",
    when: "a chip in a narrow column starts past its header",
    defects: [2],
    bad: documentOf(
      grid([
        { label: "Name", width: 160, values: ["Amara Okafor"] },
        {
          label: "Role",
          width: 96,
          values: [
            `<span style="display:inline-flex;align-items:center;gap:6px;padding:0 6px;height:20px;background:#eee;border-radius:4px;margin-inline-start:8px"><span style="width:6px;height:6px;border-radius:50%;background:teal"></span>Owner</span>`,
          ],
        },
      ]),
    ),
    good: documentOf(
      grid([
        { label: "Name", width: 160, values: ["Amara Okafor"] },
        {
          label: "Role",
          width: 96,
          values: [
            `<span style="display:inline-flex;align-items:center;gap:6px;padding:0 6px;height:20px;background:#eee;border-radius:4px"><span style="width:6px;height:6px;border-radius:50%;background:teal"></span>Owner</span>`,
          ],
        },
      ]),
    ),
  },
  {
    rule: "table.cell-edge",
    when: "a chip with a long title starts past its header",
    defects: [2],
    bad: documentOf(
      grid([
        { label: "Name", width: 160, values: ["Amara Okafor"] },
        {
          label: "Category",
          width: 360,
          values: [
            `<span style="display:inline-flex;align-items:center;gap:6px;padding:0 6px;height:20px;background:#eee;border-radius:4px;margin-inline-start:8px"><span style="width:6px;height:6px;border-radius:50%;background:teal"></span>Pendant lights and ceiling fixtures for hallways</span>`,
          ],
        },
      ]),
    ),
    good: documentOf(
      grid([
        { label: "Name", width: 160, values: ["Amara Okafor"] },
        {
          label: "Category",
          width: 360,
          values: [
            `<span style="display:inline-flex;align-items:center;gap:6px;padding:0 6px;height:20px;background:#eee;border-radius:4px"><span style="width:6px;height:6px;border-radius:50%;background:teal"></span>Pendant lights and ceiling fixtures for hallways</span>`,
          ],
        },
      ]),
    ),
  },
  {
    rule: "table.cell-edge",
    when: "a money header ends short of its right aligned values",
    defects: [2],
    bad: documentOf(
      grid([
        { label: "Order", width: 160, values: ["#1", "#2"] },
        {
          label: "Total",
          width: 160,
          values: ["$12.00", "$1,119.96"],
          head: "text-align:end;padding-inline-end:20px",
          cell: "text-align:end",
        },
      ]),
    ),
    good: documentOf(
      grid([
        { label: "Order", width: 160, values: ["#1", "#2"] },
        {
          label: "Total",
          width: 160,
          values: ["$12.00", "$1,119.96"],
          head: "text-align:end",
          cell: "text-align:end",
        },
      ]),
    ),
  },
  {
    rule: "popup.width",
    when: "a picker popup inherits an 880px trigger width",
    defects: [41],
    bad: documentOf(popup(880, PATH_OPTIONS)),
    good: documentOf(popup(320, PATH_OPTIONS)),
  },
  {
    rule: "popup.width",
    when: "a popup is far wider than its options",
    defects: [41],
    bad: documentOf(popup(460, OPTIONS)),
    good: documentOf(popup(280, OPTIONS)),
  },
  {
    rule: "clip.toolbar",
    when: "the add filter button is cut by the filter bar",
    defects: [21],
    bad: documentOf(filterBar(150)),
    good: documentOf(filterBar(260)),
  },
  {
    rule: "clip.toolbar",
    when: "a search field covers a toolbar button",
    defects: [21],
    bad: documentOf(
      '<div role="toolbar" aria-label="View" style="position:relative;display:flex;gap:8px;width:400px;height:40px;align-items:center"><button style="width:90px">+ Filter</button><input aria-label="Search" style="position:absolute;left:60px;width:200px;height:28px"></div>',
    ),
    good: documentOf(
      '<div role="toolbar" aria-label="View" style="position:relative;display:flex;gap:8px;width:400px;height:40px;align-items:center"><button style="width:90px">+ Filter</button><input aria-label="Search" style="position:absolute;left:120px;width:200px;height:28px"></div>',
    ),
  },
  {
    rule: "avatar.empty",
    when: "a chip avatar is a pastel disc without an initial",
    defects: [10, 34],
    bad: documentOf(
      '<span style="display:inline-flex;gap:4px;align-items:center"><span data-slot="avatar" style="width:14px;height:14px;border-radius:50%;background:#fde4d0"></span>Wanda Mills</span>',
    ),
    good: documentOf(
      '<span style="display:inline-flex;gap:4px;align-items:center"><span data-slot="avatar" style="display:flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:50%;background:#fde4d0;font-size:11px">W</span>Wanda Mills</span>',
    ),
  },
  {
    rule: "nav.highlight",
    when: "the active nav item paints its own highlight",
    defects: [12],
    bad: documentOf(navRail("background:#eee", "")),
    good: documentOf(
      navRail(
        "",
        '<span aria-hidden="true" style="position:absolute;top:0;left:0;width:224px;height:28px;border-radius:6px;background:#eee;transition:transform 160ms ease-out"></span>',
      ),
    ),
  },
  {
    rule: "inset.align",
    when: "the dashboard title and its sections start at different x",
    defects: [2, 40],
    bad: documentOf(pageBlocks(224)),
    good: documentOf(pageBlocks(24)),
  },
  {
    rule: "inset.align",
    when: "a list toolbar starts off the page title while a preview panel shows its own title",
    defects: [2],
    bad: documentOf(
      `<main style="display:flex;width:1000px"><div style="flex:1;padding:16px"><h1 style="margin:0 0 0 200px">Products</h1><div role="toolbar" aria-label="List"><button>Filter</button></div></div><aside style="width:400px;padding:16px"><h1 style="margin:0">Orbit lamp</h1></aside></main>`,
    ),
    good: documentOf(
      `<main style="display:flex;width:1000px"><div style="flex:1;padding:16px"><div role="toolbar" aria-label="List"><button>Filter</button></div></div><aside style="width:400px;padding:16px"><h1 style="margin:0">Orbit lamp</h1></aside></main>`,
    ),
  },
  {
    rule: "inset.align",
    when: "the record content starts off the title while a side rail holds the first section",
    defects: [2],
    bad: documentOf(railPage(224)),
    good: documentOf(railPage(24)),
  },
  {
    rule: "inset.align",
    when: "a map banner over the record places its pins by geography, not by the page inset",
    defects: [2],
    bad: documentOf(
      `<main style="display:block;width:900px"><section aria-label="Route"><div style="position:relative;height:200px;background:#eee"><button aria-label="Lisbon" style="position:absolute;left:140px;top:80px;width:28px;height:28px"></button></div></section><div style="padding:16px"><h1 style="margin:0;font-size:20px">TR-18955</h1></div></main>`,
    ),
    good: documentOf(
      `<main style="display:block;width:900px"><section aria-label="Route"><div style="position:relative;height:200px"><canvas width="900" height="200" style="display:block;width:900px;height:200px"></canvas><button aria-label="Lisbon" style="position:absolute;left:140px;top:80px;width:28px;height:28px"></button></div></section><div style="padding:16px"><h1 style="margin:0;font-size:20px">TR-18955</h1></div></main>`,
    ),
  },
  {
    rule: "content.dev-text",
    when: "a backend validation string names a query parameter",
    defects: [13],
    bad: documentOf('<div role="alert">The selected filter.status is invalid.</div>'),
    good: documentOf('<div role="alert">The Status filter can’t be applied.</div>'),
  },

  {
    rule: "inset.align",
    when: "the select checkbox sits left of the ghost view tab and the footer",
    defects: [2],
    bad: documentOf(listBlocks(12, "<span>600 orders</span>")),
    good: documentOf(
      listBlocks(16, '<span style="margin-inline-start:auto"><button>Cancel</button></span>'),
    ),
  },
  {
    rule: "table.truncated-cell",
    when: "a long name is cut while only the fixed select column has room",
    defects: [30],
    bad: documentOf(
      grid([{ label: "Name", width: 120, values: ["Candle C35 LED bulb, E27 4W"] }, spacer(300)]),
    ),
    good: documentOf(
      grid([
        { label: "", width: 40, values: ["1"], head: "padding:0" },
        { label: "Name", width: 120, values: ["Candle C35 LED bulb, E27 4W"] },
      ]),
    ),
  },
  {
    rule: "nav.highlight",
    when: "the active item paints a count badge but the highlight slides",
    defects: [12, 33],
    bad: documentOf(navRail("background:#eee", "")),
    good: documentOf(
      navRail(
        "",
        '<span aria-hidden="true" style="position:absolute;top:0;left:0;width:224px;height:28px;border-radius:6px;background:#eee;transition:transform 160ms ease-out"></span>',
      ).replace(
        ">Home<",
        '>Home<span style="margin-inline-start:auto;padding:0 6px;border-radius:999px;background:#ddd">4</span><',
      ),
    ),
  },
  {
    rule: "dashboard.boxed",
    when: "overview tiles sit in a framed grid instead of between dividers",
    defects: [16],
    bad: documentOf(
      '<main><section><div style="display:grid;grid-template-columns:repeat(3,1fr);border:1px solid #ddd"><div style="border-right:1px solid #ddd;padding:20px"><div data-slot="tile">Revenue</div></div><div style="border-right:1px solid #ddd;padding:20px"><div data-slot="tile">Orders</div></div><div style="padding:20px"><div data-slot="tile">Refunds</div></div></div></section></main>',
    ),
    good: documentOf(
      '<main><section><div style="display:grid;grid-template-columns:repeat(3,1fr)"><div style="padding:0 20px 0 0"><div data-slot="tile">Revenue</div></div><div style="border-left:1px solid #ddd;padding:0 20px"><div data-slot="tile">Orders</div></div><div style="border-left:1px solid #ddd;padding:0 0 0 20px"><div data-slot="tile">Refunds</div></div></div></section></main>',
    ),
    view: { pageKind: "dashboard" },
  },
  {
    rule: "divider.edge",
    when: "a header divider meets a panel edge drawn by both a border and a ring",
    defects: [],
    bad: documentOf(
      '<main style="margin:8px;width:600px;height:300px;overflow:hidden;border:1px solid #ddd;border-radius:8px;box-shadow:0 0 0 1px rgba(0,0,0,0.08)"><header style="height:44px;border-bottom:1px solid #ddd">Orders</header></main>',
    ),
    good: documentOf(
      '<main style="margin:8px;width:600px;height:300px;overflow:hidden;border:1px solid #ddd;border-radius:8px;box-shadow:0 1px 3px rgba(0,0,0,0.1)"><header style="height:44px;border-bottom:1px solid #ddd">Orders</header></main>',
    ),
  },
  {
    rule: "divider.edge",
    when: "a header divider runs into a panel edge drawn as an outer ring",
    defects: [],
    bad: documentOf(
      '<main style="margin:8px;width:600px;height:300px;overflow:hidden;border-radius:8px;box-shadow:0 0 0 1px rgba(0,0,0,0.08)"><header style="height:44px;border-bottom:1px solid #ddd">Orders</header></main>',
    ),
    good: documentOf(
      '<main style="margin:8px;width:600px;height:300px;overflow:hidden;border:1px solid rgba(0,0,0,0.08);border-radius:8px"><header style="height:44px;border-bottom:1px solid #ddd">Orders</header></main>',
    ),
  },
  {
    rule: "divider.edge",
    when: "a divider runs into the rounded corner of its panel",
    defects: [],
    bad: documentOf(
      '<main style="margin:8px;width:600px;height:300px;overflow:hidden;border-radius:12px;background:#fff"><header style="height:4px;border-bottom:1px solid #ddd"></header></main>',
    ),
    good: documentOf(
      '<main style="margin:8px;width:600px;height:300px;overflow:hidden;border-radius:12px;background:#fff"><header style="height:44px;border-bottom:1px solid #ddd">Orders</header></main>',
    ),
  },
  {
    rule: "timeline.empty",
    when: "the default timeline shows only bars scrolled out of view",
    defects: [],
    bad: documentOf(
      '<main><section data-slot="timeline-view"><div data-scroll="sideways" style="width:600px;height:200px;overflow:auto;position:relative"><div style="width:3000px;height:100px;position:relative"><button data-slot="timeline-bar" style="position:absolute;left:2400px;top:10px;width:100px;height:28px">TR-1</button></div></div></section></main>',
    ),
    good: documentOf(
      '<main><section data-slot="timeline-view"><div data-scroll="sideways" style="width:600px;height:200px;overflow:auto;position:relative"><div style="width:3000px;height:100px;position:relative"><button data-slot="timeline-bar" style="position:absolute;left:200px;top:10px;width:100px;height:28px">TR-1</button></div></div></section></main>',
    ),
  },
  {
    rule: "popup.clip",
    when: "a long country name runs out of its option row",
    defects: [21],
    bad: documentOf(
      popup(
        290,
        '<div role="option" style="height:28px;padding:0 8px;line-height:28px;white-space:nowrap;overflow:hidden">United Arab Emirates (AE) +971 with a long tail</div>',
      ),
    ),
    good: documentOf(
      popup(
        290,
        '<div role="option" style="display:flex;height:28px;padding:0 8px;line-height:28px;white-space:nowrap;overflow:hidden"><span style="min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis">United Arab Emirates (AE) +971 with a long tail</span></div>',
      ),
    ),
  },
  {
    rule: "popup.option-count",
    when: "a huge count squeezes its option label to an ellipsis",
    defects: [111],
    bad: documentOf(
      popup(
        180,
        '<div role="option" style="display:flex;align-items:center;gap:8px;height:28px;padding:0 8px;white-space:nowrap"><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis">Active</span><span style="flex-shrink:0">541,232,286,615,744</span><span style="width:16px;flex-shrink:0"></span></div>',
      ),
    ),
    good: documentOf(
      popup(
        180,
        '<div role="option" style="display:flex;align-items:center;gap:8px;height:28px;padding:0 8px;white-space:nowrap"><span style="flex:1 0 auto;max-width:100%;overflow:hidden;text-overflow:ellipsis">Active</span><span title="541,232,286,615,744" style="min-width:0;overflow:hidden;text-overflow:ellipsis">541.2T</span><span style="width:16px;flex-shrink:0"></span></div>',
      ),
    ),
  },
  {
    rule: "popup.header",
    when: "a picker opens upward over the app header",
    defects: [21],
    bad: documentOf(
      `<header data-slot="app-header" style="height:44px;border-bottom:1px solid #ddd"></header>${popup(320, OPTIONS).replace("top:40px", "top:10px")}`,
    ),
    good: documentOf(
      `<header data-slot="app-header" style="height:44px;border-bottom:1px solid #ddd"></header>${popup(320, OPTIONS).replace("top:40px", "top:52px")}`,
    ),
  },
  {
    rule: "form.control-surface",
    when: "a text input is transparent while the select and textarea are filled",
    defects: [53],
    bad: documentOf(
      `<form><input aria-label="Name" class="field" style="background:transparent"><button type="button" role="combobox" aria-label="Status" class="field">Active</button><textarea aria-label="Notes" class="field"></textarea></form>`,
      ".field{display:block;width:240px;height:30px;margin:8px;border:1px solid #bbb;border-radius:6px;background:#f6f6f6}",
    ),
    good: documentOf(
      `<form><input aria-label="Name" class="field"><button type="button" role="combobox" aria-label="Status" class="field">Active</button><textarea aria-label="Notes" class="field"></textarea></form>`,
      ".field{display:block;width:240px;height:30px;margin:8px;border:1px solid #bbb;border-radius:6px;background:#f6f6f6}",
    ),
  },
  {
    rule: "form.control-surface",
    when: "a valid field draws a red border, while a field shell around an invalid input may",
    defects: [53],
    bad: documentOf(
      `<form><div class="field" style="border-color:#d33"><input aria-label="Name" style="border:0;background:none;height:28px"></div><input aria-label="Email" class="field"><textarea aria-label="Notes" class="field"></textarea></form>`,
      ".field{display:block;width:240px;height:30px;margin:8px;border:1px solid #bbb;border-radius:6px;background:#fff}",
    ),
    good: documentOf(
      `<form><div class="field" style="border-color:#d33"><input aria-label="Name" aria-invalid="true" style="border:0;background:none;height:28px"></div><input aria-label="Email" class="field"><textarea aria-label="Notes" class="field"></textarea></form>`,
      ".field{display:block;width:240px;height:30px;margin:8px;border:1px solid #bbb;border-radius:6px;background:#fff}",
    ),
  },
  {
    rule: "form.control-surface",
    when: "an input group draws a lighter border than the other fields",
    defects: [53],
    bad: documentOf(
      `<form><div data-slot="input-group" class="field" style="border-color:#e6e6e6"><input aria-label="Price" style="border:0;background:none;height:28px"></div><input aria-label="Name" class="field"><textarea aria-label="Notes" class="field"></textarea></form>`,
      ".field{display:block;width:240px;height:30px;margin:8px;border:1px solid #bbb;border-radius:6px;background:#fff}",
    ),
    good: documentOf(
      `<form><div data-slot="input-group" class="field"><input aria-label="Price" style="border:0;background:none;height:28px"></div><input aria-label="Name" class="field"><textarea aria-label="Notes" class="field"></textarea></form>`,
      ".field{display:block;width:240px;height:30px;margin:8px;border:1px solid #bbb;border-radius:6px;background:#fff}",
    ),
  },
  {
    rule: "void.form",
    when: "stacked dialog fields stop at half the form width",
    defects: [110],
    bad: documentOf(
      `<div role="dialog" aria-label="Enable plan" class="dialog"><form class="stack"><label>Requests per minute<input></label><label>Requests per month<input></label><p>Empty means no limit, applied on the next request.</p><button type="submit">Save</button></form></div>`,
      ".dialog{width:520px;padding:16px;margin:8px;border:1px solid #ccc;border-radius:8px}.stack{display:flex;flex-direction:column;gap:12px}.stack label{display:flex;flex-direction:column;gap:6px;font-size:12px;max-width:240px}.stack input{height:28px;border:1px solid #bbb;border-radius:6px;padding:0 8px;font:inherit}.stack p{margin:0;font-size:12px;max-width:240px}.stack button{align-self:flex-end}",
    ),
    good: documentOf(
      `<div role="dialog" aria-label="Enable plan" class="dialog"><form class="stack"><div class="pair"><label>Requests per minute<input></label><label>Requests per month<input></label></div><p>Empty means no limit, applied on the next request.</p><button type="submit">Save</button></form></div>`,
      ".dialog{width:520px;padding:16px;margin:8px;border:1px solid #ccc;border-radius:8px}.stack{display:flex;flex-direction:column;gap:12px}.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}.stack label{display:flex;flex-direction:column;gap:6px;font-size:12px}.stack input{height:28px;border:1px solid #bbb;border-radius:6px;padding:0 8px;font:inherit}.stack p{margin:0;font-size:12px}.stack button{align-self:flex-end}",
    ),
  },
  {
    rule: "void.form",
    when: "the only field of a dialog stops at a short-field cap",
    defects: [110],
    bad: documentOf(
      `<div role="dialog" aria-label="Adjust credit" class="dialog"><form class="stack"><label>Amount<input style="width:208px"></label><p>Positive amounts add credit.</p><button type="submit">Save</button></form></div>`,
      ".dialog{box-sizing:border-box;width:448px;padding:16px;margin:8px;border:1px solid #ccc;border-radius:8px}.stack{display:flex;flex-direction:column;gap:12px}.stack label{display:flex;flex-direction:column;gap:6px;font-size:12px}.stack input{box-sizing:border-box;height:28px;border:1px solid #bbb;border-radius:6px;padding:0 8px;font:inherit}.stack p{margin:0;font-size:12px}.stack button{align-self:flex-end}.stack input{width:100%}",
    ),
    good: documentOf(
      `<div role="dialog" aria-label="Adjust credit" class="dialog"><form class="stack"><label>Amount<input></label><p>Positive amounts add credit.</p><button type="submit">Save</button></form></div>`,
      ".dialog{box-sizing:border-box;width:448px;padding:16px;margin:8px;border:1px solid #ccc;border-radius:8px}.stack{display:flex;flex-direction:column;gap:12px}.stack label{display:flex;flex-direction:column;gap:6px;font-size:12px}.stack input{box-sizing:border-box;height:28px;border:1px solid #bbb;border-radius:6px;padding:0 8px;font:inherit}.stack p{margin:0;font-size:12px}.stack button{align-self:flex-end}.stack input{width:100%}",
    ),
  },
  {
    rule: "void.form",
    when: "a lone short dialog field stops at a short-field cap under full-width fields",
    defects: [110],
    bad: documentOf(
      `<div role="dialog" aria-label="Enable plan" class="dialog"><form class="stack"><label>Name<input></label><label>Price per request<input style="width:208px"></label><div class="pair"><label>Per minute<input></label><label>Per month<input></label></div><button type="submit">Save</button></form></div>`,
      ".dialog{box-sizing:border-box;width:448px;padding:16px;margin:8px;border:1px solid #ccc;border-radius:8px}.stack{display:flex;flex-direction:column;gap:12px}.stack label{display:flex;flex-direction:column;gap:6px;font-size:12px}.stack input{box-sizing:border-box;height:28px;border:1px solid #bbb;border-radius:6px;padding:0 8px;font:inherit}.stack p{margin:0;font-size:12px}.stack button{align-self:flex-end}.stack input{width:100%}.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}",
    ),
    good: documentOf(
      `<div role="dialog" aria-label="Enable plan" class="dialog"><form class="stack"><label>Name<input></label><label>Price per request<input></label><div class="pair"><label>Per minute<input></label><label>Per month<input></label></div><button type="submit">Save</button></form></div>`,
      ".dialog{box-sizing:border-box;width:448px;padding:16px;margin:8px;border:1px solid #ccc;border-radius:8px}.stack{display:flex;flex-direction:column;gap:12px}.stack label{display:flex;flex-direction:column;gap:6px;font-size:12px}.stack input{box-sizing:border-box;height:28px;border:1px solid #bbb;border-radius:6px;padding:0 8px;font:inherit}.stack p{margin:0;font-size:12px}.stack button{align-self:flex-end}.stack input{width:100%}.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}",
    ),
  },
  {
    rule: "form.row-align",
    when: "a button in a row lines up with the label and hint block instead of the input",
    defects: [102, 104],
    bad: documentOf(
      `<form class="row"><div class="block"><label for="sku">SKU</label><input id="sku"><p>17 characters</p></div><button type="submit">Report</button></form>`,
      ".row{display:flex;align-items:flex-end;gap:12px;margin:8px}.block{display:flex;flex-direction:column;gap:6px}.block label,.block p{font-size:12px;line-height:16px;margin:0}.row input,.row select{height:28px;width:180px;border:1px solid #bbb;border-radius:6px;padding:0 8px;font:inherit}.row button{height:28px}",
    ),
    good: documentOf(
      `<form class="row"><div class="block"><label for="sku">SKU</label><input id="sku"><p>17 characters</p></div><button type="submit" style="margin-top:22px">Report</button></form>`,
      ".row{display:flex;align-items:flex-start;gap:12px;margin:8px}.block{display:flex;flex-direction:column;gap:6px}.block label,.block p{font-size:12px;line-height:16px;margin:0}.row input,.row select{height:28px;width:180px;border:1px solid #bbb;border-radius:6px;padding:0 8px;font:inherit}.row button{height:28px}",
    ),
  },
  {
    rule: "form.row-align",
    when: "a select in a toolbar row is taller than the search input",
    defects: [105],
    bad: documentOf(
      `<div class="row" role="toolbar" aria-label="Filters"><input aria-label="Search"><select aria-label="Status" style="height:32px"><option>Any</option></select></div>`,
      ".row{display:flex;align-items:center;gap:12px;margin:8px}.block{display:flex;flex-direction:column;gap:6px}.block label,.block p{font-size:12px;line-height:16px;margin:0}.row input,.row select{height:28px;width:180px;border:1px solid #bbb;border-radius:6px;padding:0 8px;font:inherit}.row button{height:28px}",
    ),
    good: documentOf(
      `<div class="row" role="toolbar" aria-label="Filters"><input aria-label="Search"><select aria-label="Status"><option>Any</option></select></div>`,
      ".row{display:flex;align-items:center;gap:12px;margin:8px}.block{display:flex;flex-direction:column;gap:6px}.block label,.block p{font-size:12px;line-height:16px;margin:0}.row input,.row select{height:28px;width:180px;border:1px solid #bbb;border-radius:6px;padding:0 8px;font:inherit}.row button{height:28px}",
    ),
  },
  {
    rule: "form.row-align",
    when: "a switch in a settings row sits lower than the inputs",
    defects: [103],
    bad: documentOf(
      `<form class="row"><input aria-label="Name"><button type="button" role="switch" aria-checked="false" aria-label="On sale" style="height:16px;width:28px;margin-top:20px"></button></form>`,
      ".row{display:flex;align-items:flex-start;gap:12px;margin:8px}.block{display:flex;flex-direction:column;gap:6px}.block label,.block p{font-size:12px;line-height:16px;margin:0}.row input,.row select{height:28px;width:180px;border:1px solid #bbb;border-radius:6px;padding:0 8px;font:inherit}.row button{height:28px}",
    ),
    good: documentOf(
      `<form class="row"><input aria-label="Name"><button type="button" role="switch" aria-checked="false" aria-label="On sale" style="height:16px;width:28px"></button></form>`,
      ".row{display:flex;align-items:center;gap:12px;margin:8px}.block{display:flex;flex-direction:column;gap:6px}.block label,.block p{font-size:12px;line-height:16px;margin:0}.row input,.row select{height:28px;width:180px;border:1px solid #bbb;border-radius:6px;padding:0 8px;font:inherit}.row button{height:28px}",
    ),
  },
  {
    rule: "field.adornment-inset",
    when: "a trailing Generate button sits further from the edge than the text start",
    defects: [107],
    bad: documentOf(
      `<div class="shell"><input aria-label="Code" value="AB23"><button type="button" aria-label="Generate" style="margin-inline-end:4px"><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16v16H4z" fill="currentColor"/></svg></button></div>`,
      ".shell{display:flex;align-items:center;gap:6px;width:240px;height:32px;margin:8px;padding:0 8px;border:1px solid #bbb;border-radius:6px;background:#fff}.shell input{flex:1;min-width:0;height:100%;border:0;outline:0;padding:0;background:none;font:inherit}.shell button{display:flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;border:0;background:none}",
    ),
    good: documentOf(
      `<div class="shell"><input aria-label="Code" value="AB23"><button type="button" aria-label="Generate" style="margin-inline-end:-2px"><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16v16H4z" fill="currentColor"/></svg></button></div>`,
      ".shell{display:flex;align-items:center;gap:6px;width:240px;height:32px;margin:8px;padding:0 8px;border:1px solid #bbb;border-radius:6px;background:#fff}.shell input{flex:1;min-width:0;height:100%;border:0;outline:0;padding:0;background:none;font:inherit}.shell button{display:flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;border:0;background:none}",
    ),
  },
  {
    rule: "field.adornment-inset",
    when: "a leading currency sits closer to the edge than a right-aligned value",
    defects: [107],
    bad: documentOf(
      `<div class="shell"><span>€</span><input aria-label="Price" placeholder="retail" style="text-align:end"><span style="width:16px;height:16px"></span></div>`,
      ".shell{display:flex;align-items:center;gap:6px;width:240px;height:32px;margin:8px;padding:0 8px;border:1px solid #bbb;border-radius:6px;background:#fff}.shell input{flex:1;min-width:0;height:100%;border:0;outline:0;padding:0;background:none;font:inherit}.shell button{display:flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;border:0;background:none}",
    ),
    good: documentOf(
      `<div class="shell"><span>€</span><input aria-label="Price" placeholder="retail" style="text-align:end"></div>`,
      ".shell{display:flex;align-items:center;gap:6px;width:240px;height:32px;margin:8px;padding:0 8px;border:1px solid #bbb;border-radius:6px;background:#fff}.shell input{flex:1;min-width:0;height:100%;border:0;outline:0;padding:0;background:none;font:inherit}.shell button{display:flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;border:0;background:none}",
    ),
  },
  {
    rule: "focus.double-ring",
    when: "a focused field keeps its gray border inside a separate accent ring",
    defects: [107],
    bad: documentOf(
      `<div class="shell"><input aria-label="Code" value="AB23"></div>`,
      ".shell{display:flex;align-items:center;gap:6px;width:240px;height:32px;margin:8px;padding:0 8px;border:1px solid #bbb;border-radius:6px;background:#fff}.shell input{flex:1;min-width:0;height:100%;border:0;outline:0;padding:0;background:none;font:inherit}.shell button{display:flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;border:0;background:none}.shell:focus-within{outline:2px solid #3355ff;outline-offset:1px}",
    ),
    good: documentOf(
      `<div class="shell"><input aria-label="Code" value="AB23"></div>`,
      ".shell{display:flex;align-items:center;gap:6px;width:240px;height:32px;margin:8px;padding:0 8px;border:1px solid #bbb;border-radius:6px;background:#fff}.shell input{flex:1;min-width:0;height:100%;border:0;outline:0;padding:0;background:none;font:inherit}.shell button{display:flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;border:0;background:none}.shell:focus-within{outline:2px solid #3355ff;outline-offset:-1px}",
    ),
  },
  {
    rule: "segmented.track",
    when: "the selected segment touches the track border",
    defects: [54],
    bad: documentOf(segmented("padding:0", "border-radius:6px"), SEGMENTED_CSS),
    good: documentOf(segmented("padding:2px", "border-radius:4px"), SEGMENTED_CSS),
  },
  {
    rule: "segmented.track",
    when: "the selected segment is rounder than the track allows",
    defects: [54],
    bad: documentOf(segmented("padding:2px", "border-radius:8px"), SEGMENTED_CSS),
    good: documentOf(segmented("padding:2px", "border-radius:4px"), SEGMENTED_CSS),
  },
  {
    rule: "segmented.track",
    when: "an underline tab strip ruled at its bottom is read as a segmented track",
    defects: [54],
    bad: documentOf(
      segmented("padding:2px", "border-radius:4px"),
      `${SEGMENTED_CSS}[role=group] button+button{border-left:1px solid #bbb}`,
    ),
    good: documentOf(
      '<div role="tablist" style="display:flex;gap:16px;border-bottom:1px solid #ddd"><button role="tab" aria-selected="true" style="border:1px solid transparent;background:none">Northwind</button><button role="tab" aria-selected="false" style="border:1px solid transparent;background:none">Contoso</button></div>',
    ),
  },
  {
    rule: "segmented.track",
    when: "segments are split by hard separator lines",
    defects: [54],
    bad: documentOf(
      segmented("padding:2px", "border-radius:4px"),
      `${SEGMENTED_CSS}[role=group] button+button{border-left:1px solid #bbb}`,
    ),
    good: documentOf(segmented("padding:2px", "border-radius:4px"), SEGMENTED_CSS),
  },
  {
    rule: "segmented.track",
    when: "a sliding thumb touches the track border",
    defects: [54],
    bad: documentOf(thumbed("top:0;height:30px"), SEGMENTED_CSS),
    good: documentOf(thumbed("top:2px;height:26px"), SEGMENTED_CSS),
  },
  {
    rule: "cursor.pointer",
    when: "a button and a menu item show the arrow cursor",
    defects: [55],
    bad: documentOf(
      `<button>Save</button><div role="menu"><div role="menuitem" tabindex="0">Archive</div></div>`,
      "button{cursor:default}",
    ),
    good: documentOf(
      `<button>Save</button><div role="menu"><div role="menuitem" tabindex="0">Archive</div></div><button disabled>Gone</button><input aria-label="Search">`,
      "button,[role=menuitem]{cursor:pointer}button:disabled{cursor:not-allowed}",
    ),
  },
  {
    rule: "form.touch-text",
    when: "a typed field is under 16px on a touch screen",
    defects: [],
    view: { width: 390, height: 844, touch: true },
    bad: documentOf(
      '<form><label>Name<input style="font-size:13px"></label><label>Notes<textarea style="font-size:14px"></textarea></label></form>',
    ),
    good: documentOf(
      '<form><label>Name<input style="font-size:16px"></label><label>Notes<textarea style="font-size:16px"></textarea></label><label><input type="checkbox" style="font-size:13px">Featured</label></form>',
    ),
  },
  {
    rule: "form.native-file",
    when: "a form shows the browser file control",
    defects: [],
    bad: documentOf('<form><label>Image<input type="file"></label></form>'),
    good: documentOf(
      `<form><span id="image">Image</span><div data-slot="file-picker" style="display:flex;height:32px;align-items:center;border:1px dashed #bbb;border-radius:6px;padding:0 8px"><input id="file" type="file" aria-labelledby="image" style="${SCREEN_READER_ONLY}">Drop an image here or <label for="file" style="cursor:pointer">choose one</label></div></form>`,
    ),
  },
  {
    rule: "name.bare-number",
    when: "a button that filters the list is named only by its count",
    defects: [],
    bad: documentOf(
      '<section><span>Pending</span><button><span style="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)">22</span><span aria-hidden="true">22</span></button><span>Show these orders</span></section>',
    ),
    good: documentOf(
      '<section><span>Pending</span><button aria-label="Pending 22"><span aria-hidden="true">22</span></button><span>Show these orders</span><nav aria-label="Pages"><a href="?p=2">2</a></nav><a href="/orders/22">#22</a><button>Show 22 more</button></section>',
    ),
  },
  {
    rule: "table.header-icon",
    when: "every column header puts a field icon before its label",
    defects: [],
    bad: headerTable([
      `<th><button>${icon(SVG_PATH_A, 14)}Customer</button></th>`,
      `<th><button>${icon(SVG_PATH_B, 14)}Status</button></th>`,
    ]),
    good: headerTable([
      `<th aria-sort="ascending"><button>Customer${icon(SVG_PATH_A, 12)}</button></th>`,
      `<th><button>Status<span style="opacity:0">${icon(SVG_PATH_A, 12)}</span></button><button aria-label="Filter status">${icon(SVG_PATH_C, 14)}</button></th>`,
    ]),
  },
  {
    rule: "scale.small-text",
    when: "a caption is set at 11px outside a keyboard hint",
    defects: [],
    bad: documentOf('<main><p>Orders</p><span style="font-size:11px">3 more</span></main>'),
    good: documentOf(
      `<main><p>Orders</p><span style="font-size:12px">3 more</span><kbd style="font-size:11px">⌘ K</kbd><span data-slot="kbd" style="font-size:11px">Esc</span><span data-slot="avatar" aria-hidden="true" style="display:inline-flex;width:16px;height:16px;border-radius:50%;background:#eee;font-size:11px">W</span><span style="${SCREEN_READER_ONLY};font-size:10px">Hidden</span></main>`,
    ),
  },
];

function headerTable(heads: readonly string[]): string {
  const cells = heads.map(() => "<td>Value</td>").join("");
  return documentOf(
    `<main><table style="width:100%"><thead><tr>${heads.join("")}</tr></thead><tbody><tr>${cells}</tr><tr>${cells}</tr></tbody></table></main>`,
    "th button{display:inline-flex;align-items:center;gap:6px;border:0;background:none}",
  );
}

function scrollFixture(scrollerStyle: string, headStyle: string): string {
  return documentOf(scrollingList(scrollerStyle, headStyle));
}

const ROW_ACTIONS_TABLE =
  '<table style="border-collapse:collapse"><tbody><tr data-slot="row"><td style="height:36px;padding:0 8px">#22</td><td class="last" style="position:relative;height:36px;white-space:nowrap">Placed on Thursday, November 12<span class="g" data-slot="row-action-group"></span></td></tr></tbody></table>';

export interface ProbeFixture {
  readonly rule: RuleId;
  readonly when: string;
  readonly defects: readonly number[];
  readonly bad: string;
  readonly good: string;
  readonly view?: FixtureView;
}

const TOOLTIP_SCRIPT =
  "<script>document.querySelectorAll('[data-tip]').forEach(function(item){item.addEventListener('mouseenter',function(){var tip=document.createElement('div');tip.setAttribute('role','tooltip');tip.textContent=item.getAttribute('aria-label');tip.style.cssText='position:fixed;left:60px;top:10px;background:#111;color:#fff;padding:2px 6px';document.body.append(tip);});});</script>";

const MENU_SCRIPT =
  "<script>var trigger=document.getElementById('t');trigger.addEventListener('click',function(){var menu=document.createElement('div');menu.setAttribute('role','menu');menu.innerHTML='<div role=\"menuitemradio\" aria-checked=\"true\">Compact density</div>';menu.style.cssText='position:fixed;left:10px;top:50px;background:#fff;border:1px solid #ccc;padding:4px';document.body.append(menu);trigger.setAttribute('aria-expanded','true');});document.addEventListener('keydown',function(event){if(event.key==='Escape'){document.querySelectorAll('[role=menu]').forEach(function(menu){menu.remove();});}});</script>";

export const PROBE_FIXTURES: readonly ProbeFixture[] = [
  {
    rule: "layout.refetch-shift",
    when: "a failed background refetch pushes the table down with a notice",
    defects: [],
    bad: documentOf(
      `<main id="m">${table(HEAD, rows(3))}</main><script>window.addEventListener("visibilitychange",function(){setTimeout(function(){var note=document.createElement("p");note.textContent="Couldn't refresh the list";note.style.cssText="height:40px;margin:0";document.getElementById("m").prepend(note);},50);});</script>`,
    ),
    good: documentOf(
      `<main id="m" style="position:relative">${table(HEAD, rows(3))}</main><script>window.addEventListener("visibilitychange",function(){setTimeout(function(){var note=document.createElement("p");note.textContent="Couldn't refresh the list";note.style.cssText="position:absolute;inset-inline:0;bottom:0;height:40px;margin:0";document.getElementById("m").append(note);},50);});</script>`,
    ),
  },
  {
    rule: "transition.missing",
    when: "a hover background change is instant",
    defects: [12],
    bad: documentOf('<button class="b">Hover me</button>', ".b:hover{background:#eee}"),
    good: documentOf(
      '<button class="b">Hover me</button>',
      ".b{transition:background-color 120ms ease-out}.b:hover{background:#eee}",
    ),
  },
  {
    rule: "sidebar.rail-tooltip",
    when: "a collapsed item shows no tooltip on hover",
    defects: [10],
    bad: documentOf(rail(railItem(icon(SVG_PATH_A, 16)))),
    good: documentOf(
      rail(railItem(icon(SVG_PATH_A, 16)).replace("<a ", "<a data-tip ")) + TOOLTIP_SCRIPT,
    ),
    view: RAIL_VIEW,
  },
  {
    rule: "content.config-setting",
    when: "a menu offers a density setting",
    defects: [9],
    bad: documentOf('<button id="t" aria-haspopup="menu">Appearance</button>') + MENU_SCRIPT,
    good: documentOf('<button id="t" aria-haspopup="menu">Appearance</button>'),
  },
  {
    rule: "a11y.axe",
    when: "an icon button has no accessible name",
    defects: [],
    bad: documentOf(`<main><h1>Orders</h1><button>${icon(SVG_PATH_A, 16)}</button></main>`),
    good: documentOf(
      `<main><h1>Orders</h1><button aria-label="Add">${icon(SVG_PATH_A, 16)}</button></main>`,
    ),
  },
  {
    rule: "a11y.axe",
    when: "a hidden span takes focus without being a popup's focus guard",
    defects: [],
    bad: documentOf(
      `<main><h1>Orders</h1><span tabindex="0" aria-hidden="true" style="${SCREEN_READER_ONLY}"></span><button>Save</button></main>`,
    ),
    good: documentOf(
      `<main><h1>Orders</h1><span data-base-ui-focus-guard="" tabindex="0" aria-hidden="true" style="${SCREEN_READER_ONLY}"></span><button>Save</button></main>`,
    ),
  },

  {
    rule: "transition.missing",
    when: "a table row hover tint snaps",
    defects: [12],
    bad: documentOf(
      table(HEAD, rows(3)),
      "td{padding:0 8px;height:36px}tbody tr:hover td{background:#eee}",
    ),
    good: documentOf(
      table(HEAD, rows(3)),
      "td{padding:0 8px;height:36px;transition:background-color 80ms ease-out}tbody tr:hover td{background:#eee}",
    ),
  },
  {
    rule: "table.row-actions",
    when: "hovered row actions are drawn over the last cell's text without hiding it",
    defects: [35],
    bad: documentOf(
      ROW_ACTIONS_TABLE,
      ".last{padding:0 8px}.g{position:absolute;inset-inline-end:0;top:0;width:96px;height:36px;opacity:0}tr:hover .g{opacity:1}",
    ),
    good: documentOf(
      ROW_ACTIONS_TABLE,
      ".last{padding:0 8px}.g{position:absolute;inset-inline-end:0;top:0;width:96px;height:36px;opacity:0;background:#eee}tr:hover .g{opacity:1}",
    ),
  },
  {
    rule: "transition.press",
    when: "outline buttons do not scale on press like the primary",
    defects: [12],
    bad: documentOf(
      '<button data-slot="button" data-variant="default">New</button><button data-slot="button" data-variant="outline">Sort</button>',
      "[data-variant=default]:active{scale:0.96}",
    ),
    good: documentOf(
      '<button data-slot="button" data-variant="default">New</button><button data-slot="button" data-variant="outline">Sort</button>',
      "[data-slot=button]:active{scale:0.96}",
    ),
  },
  {
    rule: "a11y.axe",
    when: "text stays low contrast, while text that fades in is judged after the fade",
    defects: [],
    bad: documentOf('<main><h1>Orders</h1><p style="color:#bbb">Last updated</p></main>'),
    good: documentOf(
      '<main><h1>Orders</h1><button aria-label="Add">+</button><p id="tip" style="color:#ccc;transition:color 4s linear">Add an order</p></main><script>document.addEventListener("mousemove",function(){document.getElementById("tip").style.color="#111";},{once:true});</script>',
    ),
  },

  {
    rule: "table.header-fit",
    when: "a column header wraps to two lines",
    defects: [],
    bad: documentOf(
      grid([
        { label: "Name", width: 200, values: ["Armchair"] },
        {
          label: "Planned duration minutes",
          width: 96,
          values: ["90"],
          head: "white-space:normal",
        },
      ]),
    ),
    good: documentOf(
      grid([
        { label: "Name", width: 200, values: ["Armchair"] },
        {
          label: "Planned duration minutes",
          width: 200,
          values: ["90"],
          head: "white-space:nowrap",
        },
      ]),
    ),
  },
  {
    rule: "table.header-fit",
    when: "a column header is cut with an ellipsis",
    defects: [],
    bad: documentOf(
      grid([
        { label: "Name", width: 200, values: ["Armchair"] },
        {
          label:
            '<span style="display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">Chosen candidate</span>',
          width: 80,
          values: ["Oak Nook"],
        },
      ]),
    ),
    good: documentOf(
      grid([
        { label: "Name", width: 200, values: ["Armchair"] },
        {
          label:
            '<span style="display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">Chosen candidate</span>',
          width: 180,
          values: ["Oak Nook"],
        },
      ]),
    ),
  },
  {
    rule: "divider.text-touch",
    when: "a tile's number sits flush against the divider before it",
    defects: [],
    bad: documentOf(
      '<main style="display:grid;grid-template-columns:repeat(2,200px)"><div style="padding:12px 0"><span>Requests</span><p style="font-size:22px;margin:0">12</p></div><div style="padding:12px 0;border-inline-start:1px solid #ddd"><span>Demand</span><p style="font-size:22px;margin:0">4</p></div></main>',
    ),
    good: documentOf(
      '<main style="display:grid;grid-template-columns:repeat(2,200px)"><div style="padding:12px 20px 12px 0"><span>Requests</span><p style="font-size:22px;margin:0">12</p></div><div style="padding:12px 0 12px 20px;border-inline-start:1px solid #ddd"><span>Demand</span><p style="font-size:22px;margin:0">4</p></div></main>',
    ),
  },
  {
    rule: "divider.text-touch",
    when: "text in the column before a divider runs into it",
    defects: [],
    bad: documentOf(
      '<main style="display:grid;grid-template-columns:120px 200px"><div style="padding-block:12px"><p style="margin:0;text-align:end">Most asked products</p></div><div style="padding-block:12px;padding-inline-start:20px;border-inline-start:1px solid #ddd"><p style="margin:0">Catalog</p></div></main>',
    ),
    good: documentOf(
      '<main style="display:grid;grid-template-columns:140px 200px"><div style="padding-block:12px;padding-inline-end:20px"><p style="margin:0">Most asked products</p></div><div style="padding-block:12px;padding-inline-start:20px;border-inline-start:1px solid #ddd"><p style="margin:0">Catalog</p></div></main>',
    ),
  },
  {
    rule: "transition.missing",
    when: "a row tint painted as a gradient snaps",
    defects: [12],
    bad: documentOf(
      table(HEAD, rows(3)),
      "td{padding:0 8px;height:36px;background:linear-gradient(var(--t),var(--t)),#fff}tbody tr{--t:transparent}tbody tr:hover{--t:#eee}",
    ),
    good: documentOf(
      table(HEAD, rows(3)),
      "td{padding:0 8px;height:36px;background:#fff;box-shadow:inset 0 0 0 100vmax var(--t);transition:box-shadow 80ms ease-out}tbody tr{--t:transparent}tbody tr:hover{--t:#eee}",
    ),
  },
  {
    rule: "transition.missing",
    when: "an icon inherits a colour that its button fades",
    defects: [12],
    bad: documentOf(
      `<button class="b">${icon(SVG_PATH_A, 16)}Export</button>`,
      ".b{color:#555}.b:hover{color:#111}",
    ),
    good: documentOf(
      `<button class="b">${icon(SVG_PATH_A, 16)}Export</button>`,
      ".b{color:#555;transition:color 400ms linear}.b:hover{color:#111}",
    ),
  },
];

export const OWNER_DEFECTS = Array.from({ length: 24 }, (_, index) => index + 1);
