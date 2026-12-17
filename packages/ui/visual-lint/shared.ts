export type PageKind = "dashboard" | "list" | "record" | "auth" | "other";
export type SidebarState = "expanded" | "collapsed" | "offcanvas";
export type Scheme = "light" | "dark";

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Violation {
  readonly rule: string;
  readonly message: string;
  readonly selector: string;
  readonly rect: Box;
  readonly mark?: string;
  readonly detail?: Readonly<Record<string, string | number>>;
}

export interface Proposal {
  readonly selector: string;
  readonly suggestion: string;
}

export interface InspectResult {
  readonly violations: readonly Violation[];
  readonly proposals: readonly Proposal[];
}

export interface Range {
  readonly min: number;
  readonly max: number;
}

export interface Thresholds {
  readonly cardFillHeight: number;
  readonly cardFillWidth: number;
  readonly maxBand: number;
  readonly rowTolerance: number;
  readonly edgeTolerance: number;
  readonly chartFill: number;
  readonly baselineTolerance: number;
  readonly insetTolerance: number;
  readonly control: Range;
  readonly touchControl: Range;
  readonly icon: Range;
  readonly cardPadding: Range;
  readonly titleMax: number;
  readonly numberMax: number;
  readonly heroMax: number;
  readonly tabTextMax: number;
  readonly countMinFont: number;
  readonly avatarMarginShare: number;
  readonly fillerColumnMax: number;
  readonly idColumnMax: number;
  readonly loudChroma: number;
  readonly loudArea: number;
  readonly railItem: number;
  readonly railGap: number;
  readonly railGroupGap: number;
  readonly pageScrollMinWidth: number;
  readonly columnBlankMax: number;
  readonly cellEdgeTolerance: number;
  readonly popup: Range;
  readonly popupSlack: number;
  readonly donorMin: number;
  readonly slackShareMax: number;
  readonly shortList: number;
  readonly tinyList: number;
  readonly constantRows: number;
  readonly duplicateShare: number;
  readonly duplicateRows: number;
  readonly threadText: number;
  readonly threadRows: number;
  readonly menuEntries: number;
  readonly menuGroup: number;
  readonly nameWords: number;
}

export interface Patterns {
  readonly devText: readonly string[];
  readonly placeholder: readonly string[];
  readonly configSetting: readonly string[];
  readonly hierarchyColumn: readonly string[];
  readonly dueLabel: readonly string[];
  readonly startLabel: readonly string[];
  readonly rawLabel: readonly string[];
  readonly keyHeader: readonly string[];
  readonly valueHeader: readonly string[];
  readonly speakerHeader: readonly string[];
  readonly speakerValue: readonly string[];
  readonly moneyDigits: readonly string[];
}

export interface Selectors {
  readonly ignore: string;
  readonly devOnly: string;
  readonly main: string;
  readonly panel: string;
  readonly card: string;
  readonly notCard: string;
  readonly header: string;
  readonly breadcrumbs: string;
  readonly toolbar: string;
  readonly table: string;
  readonly chart: string;
  readonly avatar: string;
  readonly baselineGroup: string;
  readonly hero: string;
  readonly inversePolarity: string;
  readonly sidebar: string;
  readonly rail: string;
  readonly sidebarFooter: string;
  readonly sidebarToggle: string;
  readonly attribution: string;
  readonly tooltip: string;
  readonly menuTrigger: string;
  readonly menu: string;
  readonly hoverTarget: string;
  readonly recordLink: string;
  readonly relatedList: string;
  readonly collectionRow: string;
  readonly popup: string;
  readonly popupTrigger: string;
  readonly navActive: string;
  readonly pressTarget: string;
  readonly facetItem: string;
  readonly tile: string;
  readonly appHeader: string;
  readonly popupItem: string;
  readonly submit: string;
  readonly rowActions: string;
  readonly board: string;
  readonly editableCell: string;
  readonly cellEditor: string;
  readonly recordTab: string;
  readonly dialogTrigger: string;
  readonly dialog: string;
  readonly missingPage: string;
  readonly loadError: string;
  readonly labelText: string;
  readonly metricsTile: string;
  readonly countTile: string;
  readonly valueTile: string;
  readonly pageScope: string;
  readonly dot: string;
  readonly mark: string;
  readonly navSection: string;
  readonly navMenu: string;
  readonly stackedRow: string;
}

export interface InspectContext {
  readonly pageKind: PageKind;
  readonly sidebar: SidebarState;
  readonly thresholds: Thresholds;
  readonly patterns: Patterns;
  readonly selectors: Selectors;
  readonly only?: readonly string[];
  readonly scope?: string;
}

export interface ContextOptions {
  readonly pageKind: PageKind;
  readonly sidebar: SidebarState;
  readonly only?: readonly string[];
  readonly scope?: string;
  readonly thresholds?: Partial<Thresholds>;
  readonly patterns?: Partial<Patterns>;
  readonly selectors?: Partial<Selectors>;
}

export interface HoverTarget {
  readonly index: number;
  readonly selector: string;
  readonly x: number;
  readonly y: number;
}

export interface VisualLintApi {
  readonly inspect: (context: InspectContext) => Promise<InspectResult>;
  readonly hoverTargets: (selector: string, limit: number) => readonly HoverTarget[];
  readonly captureState: (index: number) => void;
  readonly hoverViolation: (index: number) => Violation | undefined;
  readonly pressTargets: (selector: string, limit: number) => readonly HoverTarget[];
  readonly pressState: (index: number) => string;
  readonly pressViolations: (pressed: Readonly<Record<number, string>>) => readonly Violation[];
  readonly railTargets: (context: InspectContext) => readonly HoverTarget[];
  readonly tooltipShown: (selector: string) => boolean;
  readonly menuTriggers: (context: InspectContext, limit: number) => readonly HoverTarget[];
  readonly rowTargets: (context: InspectContext, limit: number) => readonly HoverTarget[];
  readonly rowActionsViolation: (context: InspectContext, index: number) => Violation | undefined;
  readonly settle: (quietMs?: number) => Promise<void>;
  readonly locate: (mark: string) => Box | undefined;
}

declare global {
  interface Window {
    __admigoVisualLint?: VisualLintApi;
  }
}

export const RULES = {
  "overflow.text": "Text overflows its box without an ellipsis",
  "overflow.avatar": "Avatar initials touch or leave the shape",
  "overflow.dialog": "A dialog extends past the edge of the viewport",
  "void.card": "Card content leaves a large empty area",
  "void.band": "Empty vertical band between header blocks or toolbar rows",
  "void.grid-gap": "Gap between grid rows is larger than the grid gap",
  "grid.row-bottoms": "Cards on one row end at different heights",
  "grid.row-fill": "A row of cards leaves part of its container empty",
  "fill.table": "Table does not span the panel width",
  "table.id-width": "Identifier column is wider than an identifier needs",
  "count.bare": "A count beside a label is bare text instead of a count badge",
  "rail.full-height": "A rail's vertical hairline stops short of its container",
  "inset.symmetric": "A content column has different insets on its left and right",
  "scroll.region": "A content region overflows sideways and scrolls horizontally",
  "border.double": "Two parallel hairlines run within 3px of each other",
  "header.hairline": "Bottom hairlines of side-by-side region headers do not line up",
  "fill.chart": "Chart and legend leave wide side margins in the card",
  "chart.concentric-rings": "Part-of-whole data drawn as concentric rings",
  "baseline.group": "Text that belongs together is off a shared baseline",
  "title.count": "Page title count is plain text instead of a badge",
  "align.optical-center": "Icon, badge, tile or avatar is off the optical center of its text",
  "scale.control": "Control height outside the scale",
  "scale.icon": "Icon size outside the scale",
  "scale.card-padding": "Card padding outside the scale",
  "scale.title": "Heading or text larger than the scale allows",
  "scale.small-text": "Text outside a keyboard hint or avatar initial is smaller than 12px",
  "scale.number": "KPI value larger than the scale allows",
  "scale.tab": "Tab label larger than the scale allows",
  "scroll.page": "The page body scrolls",
  "clip.border": "A border, ring or rounded edge is cut off by a clipping ancestor",
  "clip.glyph": "Descenders or accents of text are cut off by a clipping box",
  "scroll.list": "List rows cannot be scrolled into view with the header visible",
  "inset.align": "Header blocks and the first column start at different insets",
  "table.vertical-dividers": "Table draws vertical column dividers on some rows only",
  "table.separators": "Header and body row separators differ",
  "tabs.indicator": "Tab underline is wider than its label, floating or rounded",
  "tabs.count": "Tab counts are styled differently between tabs",
  "color.loud-fill": "Large saturated fill on a non-interactive surface",
  "kpi.delta-polarity": "Delta color contradicts its direction",
  "chart.series-contrast": "A chart series, segment or legend dot fades into its surface",
  "cards.repeated-icon": "Every card in a group repeats the same icon",
  "content.dev-text": "Developer-only text visible to end users",
  "content.placeholder": "Placeholder or unrealistic seed data",
  "content.date-order": "Due date falls before the start date",
  "content.config-setting": "Deployment setting exposed as a user control",
  "data.flat-hierarchy": "Hierarchical data shown as a flat table",
  "structure.breadcrumbs": "Page has no breadcrumbs",
  "structure.attribution": "Admigo attribution missing",
  "sidebar.rail-item": "Collapsed sidebar item hit area is not square at the rail size",
  "sidebar.rail-gap": "Collapsed sidebar items are spread too far apart",
  "sidebar.rail-dot": "Collapsed sidebar item shows only a dot",
  "sidebar.rail-loud": "Collapsed sidebar shows a saturated tile",
  "sidebar.rail-tooltip": "Collapsed sidebar item has no tooltip",
  "sidebar.user-card": "Sidebar user card shows a single line",
  "transition.missing": "State change on hover has no transition",
  "transition.press": "A button gives no press feedback while other buttons do",
  "nav.highlight":
    "The active navigation highlight is painted per item instead of one moving element",
  "table.truncated-cell":
    "A cell is cut with an ellipsis while its value has a fixed size or the table has free space",
  "table.column-slack": "One column takes most of the table's free width",
  "table.cell-edge": "Header and body cells of a column start at different edges",
  "table.double-truncation": "A cell cuts both its value and its secondary line",
  "table.header-fit": "A column header wraps to a second line or is cut with an ellipsis",
  "table.header-icon": "A column header shows a decorative icon while it is not sorted",
  "divider.text-touch": "Text sits flush against a vertical divider",
  "table.row-actions": "Row actions shown on hover cover text in the row",
  "popup.width": "A popup is wider than its content needs",
  "clip.toolbar": "A toolbar control is cut off or covered by a neighbor",
  "avatar.empty": "An avatar renders as a blank disc without initials or image",
  "popup.clip": "A popup option is cut off sideways",
  "popup.option-count": "An option label is cut with an ellipsis to make room for its count",
  "popup.header": "A popup covers the app header",
  "dashboard.boxed": "A dashboard tile or its grid is wrapped in a bordered box",
  "divider.edge": "A divider meets a rounded panel corner or a doubled panel edge",
  "timeline.empty": "A timeline opens with no bar in view and no empty-period message",
  "a11y.axe": "Serious or critical accessibility violation",
  "layout.refetch-shift": "Layout moves when the page refetches its data in the background",
  "form.control-surface": "Form controls in one form differ in fill or border",
  "form.row-align": "Controls sharing a row sit on different center lines or heights",
  "void.form":
    "A dialog field, or the fields of a narrow form, leave a wide empty strip beside them",
  "field.adornment-inset":
    "A field's adornment sits at a different inset from the edge than the text on the other side",
  "focus.double-ring": "A focused field draws its border and a separate focus ring",
  "segmented.track":
    "A segmented control's selected segment touches the track, mismatches its radius or is split by separators",
  "cursor.pointer": "A clickable element shows the arrow cursor",
  "form.touch-text":
    "A typed field on a touch screen has text under 16px, so phones zoom in on focus",
  "form.native-file": "A form shows the browser's own file control",
  "name.bare-number": "A control's accessible name is only a number",
  "route.not-found": "A crawled link or click lands on a missing page or an error state",
  "http.client-error": "The screen's API requests answer with an HTTP error",
  "content.raw-label": "A header, label or tile shows a raw field name",
  "identity.person-dot": "A person is marked with a dot instead of an avatar",
  "identity.dot-only": "Every named record of a short list is marked with a meaningless dot",
  "data.key-value-table": "Label and value statistics are shown as a two-column table",
  "table.value-dropped": "The phone layout keeps the labels of a list and drops its values",
  "data.thread-as-table": "A conversation is shown as a table",
  "data.constant-column": "A column shows the same value in every row",
  "data.unfiltered-related": "A related list shows the same rows on more than one record",
  "data.duplicate-column": "Two columns repeat the same text",
  "data.media-without-picture": "A list of images shows its items without the pictures",
  "data.gallery-without-pictures": "A gallery view shows cards without a single picture",
  "data.picture-as-link": "A picture shows as its address instead of the picture",
  "data.broken-picture": "A picture does not load",
  "kpi.trivial-tile": "A metrics tile says nothing about the data",
  "format.money-digits": "Money shows more decimals than it needs or rounds small amounts to zero",
  "nav.budget": "The menu has more entries than people can scan",
  "nav.child-in-menu": "A resource that belongs inside its parent is a menu entry",
  "nav.monitor-as-table": "A monitor or statistics resource is a menu entry shown as a table",
  "nav.orphan-page": "A resource can be reached from nowhere",
  "record.section-order": "A who-and-when list sits above the conversation or work on a record",
  "content.enum-alarm": "A descriptive value carries a state color",
  "content.dangling-separator": "A separator dot stands with nothing on one side",
} as const;

export type RuleId = keyof typeof RULES;

export const FIXES: Readonly<Record<RuleId, string>> = {
  "overflow.text":
    "Give the text room or truncate it with an ellipsis and a tooltip; do not set fixed widths on labels.",
  "overflow.dialog":
    "Cap the dialog at the viewport height and let its body scroll between a sticky header and footer.",
  "overflow.avatar":
    "Render avatars through the shared avatar so initials are sized to the shape; do not change its size with CSS.",
  "void.card":
    "Let the card fit its content: remove fixed heights and min-heights, or put more of the record's facts in it.",
  "void.band":
    "Remove the extra margin, padding or empty wrapper between the header blocks; keep the 8–16px spacing scale.",
  "void.grid-gap":
    "Use one gap value for the grid rows and columns instead of extra margins on the items.",
  "grid.row-bottoms":
    "Stretch cards in a row to one height (align-items: stretch) or give them comparable content.",
  "grid.row-fill":
    "Let the row fill its container: use flexible columns or fewer, wider items instead of fixed widths.",
  "fill.table":
    "Let the table take the full panel width; remove max-width or fixed width on the table and its wrapper.",
  "table.id-width":
    "Keep identifier columns narrow (about 112px) and let flexible columns take the free width.",
  "count.bare":
    "Show counts with the shared count badge, as the built-in navigation, tabs and breadcrumbs do.",
  "rail.full-height":
    "Let the rail's border run the full height of its container; do not size the rail to its content.",
  "inset.symmetric":
    "Use the same inline padding on both sides of the content column; avoid one-sided margins.",
  "scroll.region":
    'Let the content wrap or shrink to the region width; only tables, and strips marked data-scroll="sideways", may scroll sideways inside their own frame.',
  "border.double":
    "Remove the border on your wrapper or on the inner element; panels already draw their own edge.",
  "header.hairline":
    "Give side-by-side region headers the same height so their bottom hairlines line up.",
  "fill.chart": "Let the chart fill the card width; remove fixed chart widths and side padding.",
  "chart.concentric-rings":
    "Show part-of-whole data as one donut or a stacked bar, not as concentric rings.",
  "baseline.group":
    "Align values, units and delta pills on one text baseline (items-baseline) or mark them with data-baseline-group.",
  "title.count": "Show the page title count with the shared count badge.",
  "align.optical-center":
    "Center the icon, badge or avatar on the text's cap height instead of its line box.",
  "scale.control":
    "Keep controls 28–32px high (28–44px under a coarse pointer, where the shared controls grow to 40px), or up to 48px for a two-line block such as a name over an email; remove custom heights and padding on buttons and inputs.",
  "scale.icon":
    "Keep icons 14–16px and chevrons, sort arrows and tree toggles (data-slot chevron, sort-arrow, tree-toggle) 12–16px; remove custom icon sizes.",
  "scale.card-padding":
    "Keep card padding at 12–16px; use the spacing tokens instead of larger padding.",
  "scale.title": "Keep headings at 20px or less on list and record pages; use the type scale.",
  "scale.small-text":
    "Keep text at 12px (`text-xs`) or more; 11px (`text-2xs`) is only for keyboard hints in a `kbd` and the initials of a 16px or 20px avatar.",
  "scale.number": "Keep key numbers at 28px or less (36px for one dashboard hero value).",
  "scale.tab": "Keep tab labels at 14px or less; do not enlarge the view tabs.",
  "scroll.page":
    "Keep the page body fixed and let the content regions scroll; remove heights that push the body past the viewport.",
  "clip.border":
    "Give the clipped element inner padding or move its ring inside, so overflow-hidden ancestors do not cut its edge.",
  "clip.glyph":
    "Give text enough line height or padding inside its clipping box so descenders and accents stay visible.",
  "scroll.list":
    "Let the list body scroll inside its panel with the header fixed; remove fixed heights on the list wrapper.",
  "inset.align":
    "Start the header blocks and the first column at the same inset; use the page inset tokens.",
  "table.vertical-dividers":
    "Draw vertical column dividers on every row, as a full grid, or on none; never on the header or the body alone.",
  "table.separators":
    "Use the same separator width for header and body rows; the header underline may be one step stronger than evenly drawn row separators.",
  "tabs.indicator": "Keep the tab underline as wide as the label, flat and attached to the bar.",
  "tabs.count": "Style every tab count the same; only its color may change with the active tab.",
  "color.loud-fill":
    "Use a neutral surface with a small hue dot or accent mark instead of a large saturated fill; mark a bar that charts data with data-chart.",
  "chart.series-contrast":
    "Give every series, segment and legend dot at least 3:1 contrast with the surface in light and dark; use the chart tokens, not a near-surface gray.",
  "kpi.delta-polarity":
    "Set the metric's polarity (up-good, down-good or neutral) so the delta color matches its meaning.",
  "cards.repeated-icon":
    "Give each card a meaningful icon or none at all; never repeat one icon on every card.",
  "content.dev-text":
    "Replace developer text (endpoints, field paths, undefined, NaN) with user-facing copy or hide the element.",
  "content.placeholder":
    "Replace lorem ipsum and placeholder people with realistic data for the domain.",
  "content.date-order":
    "Fix the data or the field mapping so due dates fall after their start dates.",
  "content.config-setting":
    "Move deployment settings such as density into configuration; do not expose them as user controls.",
  "data.flat-hierarchy":
    "Mark the parent relation so the resource renders as a tree on every surface.",
  "structure.breadcrumbs": "Keep the Header in your layout so every page shows its breadcrumbs.",
  "structure.attribution": "Keep the Admigo mark (AdmigoBadge) in the sidebar, rail or top bar.",
  "sidebar.rail-item":
    "Keep collapsed sidebar items square at the rail size; do not resize them with CSS.",
  "sidebar.rail-gap": "Remove extra spacing between collapsed sidebar items.",
  "sidebar.rail-dot":
    "Give every navigation item an icon so the collapsed sidebar does not fall back to dots.",
  "sidebar.rail-loud": "Keep the collapsed sidebar neutral; avoid saturated tiles and brand fills.",
  "sidebar.rail-tooltip": "Give every collapsed sidebar item a label so its tooltip can show.",
  "sidebar.user-card":
    "Show the user's name and a second line such as email or role in the user card; a card whose session has only a name sets data-name-only.",
  "transition.missing":
    "Add a short transition (the motion tokens) to hover state changes in your components.",
  "transition.press": "Use the shared Button so it gives the same press feedback as other buttons.",
  "nav.highlight":
    "Use the built-in navigation so the active highlight is one element that moves between items.",
  "table.truncated-cell":
    "Size fixed-format columns to their values and let free table width go to truncated text columns.",
  "table.column-slack":
    "Spread the free width across flexible columns; cap identifier, number and date columns.",
  "table.cell-edge": "Use the same inline padding for header and body cells of a column.",
  "table.double-truncation":
    "Show one value per column: move identifiers and categories to their own columns and keep at most one short secondary field, which drops out while the value is cut.",
  "table.header-fit":
    "Keep headers on one line; give the column at least its header width and hide low-priority columns instead.",
  "table.header-icon":
    "Show a header as its label alone; an icon appears only for the active sort direction or as an icon-only control such as a filter button.",
  "divider.text-touch":
    "Pad both sides of every column divider and put the padding on a wrapper you own, not on user content.",
  "table.row-actions":
    "Place row actions in their own column or over empty space so they never cover text.",
  "popup.width":
    "Size the popup to its content (280–480px) instead of the trigger or the page width.",
  "clip.toolbar":
    "Let toolbar controls wrap or collapse into a menu instead of overlapping or being cut off.",
  "avatar.empty": "Pass a name or image to the avatar so it shows initials or a picture.",
  "popup.clip":
    "Let popup options wrap or widen the popup within its 280–480px range so options are not cut off.",
  "popup.option-count":
    "Let the label keep its text and truncate the count first; write large counts compact (3.9T) with the exact value in a tooltip and the accessible name.",
  "popup.header": "Open popups below or beside their trigger, under the app header's layer.",
  "dashboard.boxed":
    "Place dashboard tiles directly on the surface and split sections with hairlines; remove bordered wrappers.",
  "divider.edge":
    "Draw dividers inside the panel's clipped content so they stop at its inner edge; remove extra panel borders.",
  "timeline.empty":
    "Open the timeline on a period that has records or show an empty-period message.",
  "a11y.axe": "Fix the accessibility issue named in the message; the rule link explains how.",
  "layout.refetch-shift":
    "Keep previous data on screen while refetching and reserve space for content that loads later.",
  "field.adornment-inset":
    "Inset leading and trailing adornments (currency, icons, Generate, clear) like the text padding on the other side, measured on the icon box; right-aligned values end where the leading adornment starts.",
  "focus.double-ring":
    "Draw one focus ring: an outline over the border (negative offset of the border width) or a border that turns into the ring, not both.",
  "void.form":
    "Let fields in a dialog or narrow form span the content width, and pair short fields two per row with form sections instead of capping their width.",
  "form.row-align":
    "Place the row in FormRow (or a row form layout) so every control sits on the input box at the control height; keep labels and hints outside that line.",
  "form.control-surface":
    "Use the shared form controls so every control in a form has the same fill and border.",
  "segmented.track":
    "Use the shared segmented control; do not restyle its track, radius or separators.",
  "cursor.pointer": "Give clickable elements cursor: pointer, or use a button or link element.",
  "form.touch-text":
    "Use the shared inputs, which grow to 16px text under a coarse pointer; do not pin a smaller font size on an input, textarea or select.",
  "form.native-file":
    "Type the field `file` or `image` so the form draws the file picker; in custom markup hide the input visually and label it from a drop zone.",
  "name.bare-number":
    'Name the control by what the number counts and what it does, for example aria-label="Pending 22" with the hint as its description.',
  "route.not-found":
    "Link only to operations the resource has: give the target a `get` route or leave its rows unopenable, and never hand-route to `/<resource>/<id>`. A nested child belongs inside its parent: set `parent: { resource, field }` in its resource override instead of a `foreignKey` of `id`.",
  "http.client-error":
    "Make the screen send only requests the backend accepts: a saved view must not repeat a filter the band adds, `restOptions.resources.<name>.filterOps` lists only declared filters, and `operations.<op>: false` turns off routes the backend lacks.",
  "content.raw-label":
    'Name the field for people in `fields.<name>.label` of the resource override ("Searches (24 h)", "Cost") and carry the unit in `type`, `money` or `format`, never in the label.',
  "identity.person-dot":
    'Type the email field `fields.<name>.type: "email"` and set `titleField` to the name (or the email) so people get initials avatars; set `imageField` when the API has a picture URL.',
  "identity.dot-only":
    "Give named providers, brands and sources a mark: keep the default monogram, or set `face.logo` or `face.site` in the resource override when the API has a logo URL or domain.",
  "data.key-value-table":
    'Show label and value rows as facts: set `role: "stats"` in the resource override so they render as metrics on the Status page, or build a page from `Facts` and `Metric` with `useEndpoint`.',
  "table.value-dropped":
    'Show label and value rows as facts (`role: "stats"` in the resource override) so the phone layout stacks label and value instead of dropping the value column.',
  "data.thread-as-table":
    "Let message children render as a thread: remove `display.threads.<relation>: false`, and keep the speaker an enum field and the body a text field so the thread can align them.",
  "data.constant-column":
    "Hide a column that is the same in every row (`hiddenFields` in the resource override) or leave it in Display; it carries no information.",
  "data.unfiltered-related":
    "Let the related list show only the record's rows: declare the child list's filter by its key in the API (then `admigo init --refresh`), or a nested route such as `/trips/{id}/bookings`; when the API cannot filter, set `fields.<key>.filterOps: []` in the child's resource override so Admigo matches the rows on the client. When the child links by a title or name two records can share, link it by the parent id (`parent: { resource, field }`); declare `fields.<key>.unique: true` on the parent only when that value never repeats.",
  "data.duplicate-column":
    "Show each fact once: hide one of the two columns (`hiddenFields`) or point `titleField` at the record's own name instead of a relation's label.",
  "data.media-without-picture":
    'Show images as pictures: a list of `{ url, width, height }` items renders as a gallery on its own, so do not replace it with text items; cards need the picture named, as in `display.fields.<resource>.<field>: { as: "cards", item: { title: "{position}", image: "{url}" } }`.',
  "data.gallery-without-pictures":
    'Offer the gallery only when list rows carry a picture: Admigo leaves fields marked `absentFrom: ["list"]` out of the cards, so return the picture (or a thumbnail) from the list endpoint, point `imageField` at a field the list returns, or open the list as a table with `display.views.<resource>`.',
  "data.picture-as-link":
    'Show pictures as pictures: type the field as an image in the resource override (`fields.<field>: { type: "image" }`), which also trusts the host it loads from; for an object or list of pictures name the address part `url`, `src` or `path` under a field named for images. A `url` field shows a picture by itself only from the admin\'s own host, and Markdown bodies load outside images only from hosts in `images={{ allow: ["cdn.example.com"] }}`.',
  "data.broken-picture":
    "Make the picture address load from the admin: return absolute URLs (or paths on the admin's own host), let the image host serve the admin's origin without a sign-in, and give records several image fields only when each one loads; Admigo tries the next filled image when one fails.",
  "kpi.trivial-tile":
    'Show tiles that mean something: no "This page" scope when every row is loaded, no averages of three rows or fewer; pick measures in `display.metrics.<resource>` or turn the band off with `display.metrics.<resource>: false`.',
  "format.money-digits":
    "Set the field's digits once (`fields.<name>.money.fractionDigits`); tiles, headers and `Metric` follow them, so do not format amounts in custom code.",
  "nav.budget":
    'Keep the menu small: at most 9 top-level entries and 7 per group in `display.navigation`; children live inside their parent (`parent` in the resource override), monitors on the Status page (`role: "monitor"`), reference tables in the Data hub (`role: "reference"`). A hand-written menu: run `admigo upgrade --navigation rewrite` (keeps your groups) or `--navigation drop` (the menu follows roles); it prints the diff first.',
  "nav.child-in-menu":
    "Take the child out of `display.navigation`; it shows on its parent's record and peek (`parent: { resource, field }` in its resource override). Promote it only when people work through it across parents. `admigo upgrade --navigation rewrite` takes every child, monitor and reference table out of the menu and prints the diff first.",
  "nav.monitor-as-table":
    'Take monitors and statistics out of `display.navigation`; with `role: "monitor"` or `role: "stats"` in the resource override they fold into the Status page as state rows and metrics. `admigo upgrade --navigation rewrite` does it for the whole menu.',
  "nav.orphan-page":
    "Make every resource reachable: list it in `display.navigation` or a hub, show it inside its parent (`parent` in the resource override), or leave it out with `exclude`.",
  "record.section-order":
    "Keep conversations and work children above lists of who did what and when: Admigo puts threads first and folds audit lists last, so drop a custom order that puts one first (`display.tabs`, `sections`), or hide the audit list from the parent with `hiddenRelations` in its resource override.",
  "content.dangling-separator":
    'Put a separator only between parts that have a value: Admigo\'s cards, rows and threads leave empty fields out of a line, so a custom line built with `·` must skip empty values before joining (`[a, b].filter(Boolean).join(" · ")`) instead of printing the dot unconditionally.',
  "content.enum-alarm":
    'Color only state values: a field named `status`, `state` or `health` gets state colors, and `display.statuses."<resource>.<field>"` styles one by hand; units, kinds and sources stay quiet chips, so do not pin red, green or amber on them.',
};

export const BLOCKING_RULES: ReadonlySet<string> = new Set([
  "a11y.axe",
  "content.dev-text",
  "content.config-setting",
  "route.not-found",
  "http.client-error",
  "content.raw-label",
  "identity.person-dot",
  "identity.dot-only",
  "data.key-value-table",
  "table.value-dropped",
  "data.thread-as-table",
  "data.constant-column",
  "data.unfiltered-related",
  "data.duplicate-column",
  "data.media-without-picture",
  "data.gallery-without-pictures",
  "data.picture-as-link",
  "kpi.trivial-tile",
  "format.money-digits",
  "nav.budget",
  "nav.child-in-menu",
  "nav.monitor-as-table",
  "nav.orphan-page",
  "record.section-order",
  "content.enum-alarm",
  "table.header-icon",
  "scale.small-text",
  "content.dangling-separator",
]);

export const SITE_RULES: ReadonlySet<string> = new Set([
  "nav.budget",
  "nav.child-in-menu",
  "nav.monitor-as-table",
  "nav.orphan-page",
]);

export const DEFAULT_THRESHOLDS: Thresholds = {
  cardFillHeight: 0.7,
  cardFillWidth: 0,
  maxBand: 24,
  rowTolerance: 1,
  edgeTolerance: 2,
  chartFill: 0.9,
  baselineTolerance: 1,
  insetTolerance: 1,
  control: { min: 28, max: 32 },
  touchControl: { min: 28, max: 44 },
  icon: { min: 14, max: 16 },
  cardPadding: { min: 12, max: 16 },
  titleMax: 20,
  numberMax: 28,
  heroMax: 36,
  tabTextMax: 14,
  countMinFont: 12,
  avatarMarginShare: 0.1,
  fillerColumnMax: 24,
  idColumnMax: 112,
  loudChroma: 0.07,
  loudArea: 1500,
  railItem: 32,
  railGap: 4,
  railGroupGap: 12,
  pageScrollMinWidth: 1024,
  columnBlankMax: 80,
  cellEdgeTolerance: 2.5,
  popup: { min: 280, max: 480 },
  popupSlack: 160,
  donorMin: 40,
  slackShareMax: 0.4,
  shortList: 50,
  tinyList: 3,
  constantRows: 10,
  duplicateShare: 0.9,
  duplicateRows: 5,
  threadText: 60,
  threadRows: 3,
  menuEntries: 9,
  menuGroup: 7,
  nameWords: 4,
};

export const DEFAULT_PATTERNS: Patterns = {
  devText: [
    String.raw`\b(GET|POST|PUT|PATCH|DELETE) \/`,
    String.raw`aggregate\?`,
    String.raw`needs an aggregate endpoint`,
    String.raw`\bendpoint\b`,
    String.raw`\[object Object\]`,
    String.raw`\bundefined\b`,
    String.raw`\bNaN\b`,
    String.raw`Invalid Date`,
    String.raw`^[a-z]+(\.[a-zA-Z]+){2,}$`,
    String.raw`\b[a-z]+(_[a-z]+)*\.[a-z]+(_[a-z]+)* (is|are|must|field|may)\b`,
  ],
  placeholder: [
    String.raw`\blorem\b`,
    String.raw`\bipsum\b`,
    String.raw`\bdolor sit\b`,
    String.raw`\bProf\.`,
    String.raw`\bDr\.`,
    String.raw`\bPhD\b`,
    String.raw`\bDVM\b`,
    String.raw`\bDDS\b`,
    String.raw`\bJr\.`,
    String.raw`\bSr\.`,
    String.raw`\bMrs?\.`,
    String.raw`\bMs\.`,
  ],
  configSetting: [String.raw`\bdensity\b`, String.raw`\bcompact\b`, String.raw`\bcomfortable\b`],
  hierarchyColumn: [String.raw`^parent\b`],
  dueLabel: [String.raw`\bdue\b`],
  startLabel: [String.raw`\b(placed|created|issued|ordered)\b`],
  rawLabel: [
    String.raw`\b[A-Za-z]+\d+[a-z]+\b`,
    String.raw`\b[A-Za-z]+ (usd|eur|gbp|ms|secs?|pct|ids?|url|uuid)\b`,
    String.raw`^[a-z]+[A-Z][A-Za-z\d]*$`,
    String.raw`^[a-z\d]+(_[a-z\d]+)+$`,
  ],
  keyHeader: [String.raw`^(label|key|metric|stat|statistic|measure)$`],
  valueHeader: [String.raw`^(value|count|amount|total|number|figure|result)$`],
  speakerHeader: [String.raw`^(role|sender|author|from|speaker|who)$`],
  speakerValue: [
    String.raw`^(user|assistant|system|tool|bot|agent|customer|human|ai|model|operator|support|staff)$`,
  ],
  moneyDigits: [
    String.raw`[$€£¥₽]\s?-?\d[\d,]*\.\d{5,}`,
    String.raw`\b\d[\d,]*\.\d{5,}\s?(USD|EUR|GBP)\b`,
  ],
};

export const DEFAULT_SELECTORS: Selectors = {
  ignore: "[data-visual-lint-ignore]",
  devOnly: "[data-dev-only], [data-visual-lint-dev]",
  main: "main, [data-slot=sidebar-inset]",
  panel: "main, [data-slot=sidebar-inset], [data-panel]",
  card: "[data-slot=card], [data-card], [data-visual-lint=card], [role=alert], [data-slot=empty], [data-slot=error-state], [data-slot=alert]",
  notCard:
    "[data-slot=sidebar], [data-slot=sidebar-inner], [data-slot=sidebar-container], [role=dialog], [role=menu], [role=listbox], [role=tooltip], [data-slot=input-group], [data-slot=popover-content], [data-slot=hover-card-content], [data-slot=select-content]",
  header: "[data-slot=page-header], [data-page-header], [data-visual-lint=header], main header",
  breadcrumbs: "nav[aria-label*=readcrumb], [data-slot=breadcrumb]",
  toolbar: "[role=toolbar], [data-slot=toolbar]",
  table: "table, [role=grid], [role=table], [role=treegrid]",
  chart: "[data-slot=chart], [data-chart]",
  avatar: "[data-slot=avatar], [data-avatar]",
  baselineGroup: "[data-baseline-group]",
  hero: "[data-hero]",
  inversePolarity: "[data-polarity=inverse]",
  sidebar: "[data-slot=sidebar]",
  rail: "[data-slot=sidebar][data-state=collapsed] [data-slot=sidebar-inner]",
  sidebarFooter: "[data-slot=sidebar-footer], [data-sidebar=footer]",
  sidebarToggle:
    "[data-slot=sidebar-trigger], [data-sidebar=trigger], [data-slot=sidebar-rail], [data-sidebar=rail]",
  attribution: "a[href*='admigo'], [data-slot='attribution']",
  tooltip: "[role=tooltip], [data-slot=tooltip-content], [data-slot=popover-content]",
  menuTrigger: "[aria-haspopup=menu]",
  menu: "[role=menu]",
  hoverTarget:
    "a[href], button, [role=button], [role=tab], [role=menuitem], [role=option], [role=switch], [role=checkbox], summary, select, input:not([type=hidden]), tbody tr, [role=row]",
  recordLink: "[data-row-id][data-openable]",
  relatedList: "[data-slot=related-list]",
  collectionRow:
    "[data-slot=related-list] [data-row-id], [data-slot=related-feed] li, [data-slot=related-thread] li, [data-slot=items-table] [data-slot=item-row], [data-slot=catalog-table] [data-slot=catalog-row][data-state=on]",
  popup:
    "[role=listbox], [role=menu], [role=tree], [data-slot=popover-content], [data-slot=combobox-content], [data-slot=select-content]",
  popupTrigger:
    "[aria-haspopup=menu], [aria-haspopup=listbox], [aria-haspopup=tree], [role=combobox]",
  navActive: "[aria-current=page], [data-active=true]",
  pressTarget: "button[data-slot=button], [data-slot=button][role=button], a[data-slot=button]",
  facetItem: "[data-slot=tree-facet] [role=treeitem]",
  tile: "[data-slot=tile], [data-slot=today-metric], [data-slot=attention], [data-slot=recent], [data-slot=ranking]",
  appHeader: "[data-slot=app-header]",
  popupItem:
    "[role=option], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [role=treeitem]",
  submit: "form [type=submit]",
  rowActions: "[data-slot=row-action-group]",
  board: "[data-slot=board]",
  editableCell: "tbody tr[data-slot=row] td[data-editable]",
  cellEditor: "[data-slot=inline-editor]",
  recordTab:
    "main [data-slot=tabs-list] [role=tab], [data-slot=sidebar-inset] [data-slot=tabs-list] [role=tab]",
  dialogTrigger:
    "main button[aria-haspopup=dialog]:not(:disabled), [data-slot=sidebar-inset] button[aria-haspopup=dialog]:not(:disabled)",
  dialog: "[role=dialog], [role=alertdialog]",
  missingPage: '[data-slot=empty]:has(> [data-slot=empty-header] > [role=heading][aria-level="1"])',
  loadError: "[data-slot=error-state], [data-slot=metrics-tile] [role=alert]",
  labelText:
    "th, [role=columnheader], dt, label, legend, [role=tab], [data-slot=metrics-tile], [data-slot=tile]",
  metricsTile: "[data-slot=metrics-tile]",
  countTile: "[data-slot=metrics-tile][data-kind=count] data[value]",
  valueTile:
    "[data-slot=metrics-tile][data-kind=value][data-fn=average], [data-slot=metrics-tile][data-kind=value]:not([data-fn])",
  pageScope:
    "[data-scope=page], [data-slot=metrics-tile] span:not(:has(data)) > span + [data-slot=tooltip-trigger]:not(:has(svg))",
  dot: "[data-slot=hue-dot]",
  mark: "[data-slot=avatar], [data-avatar], [data-slot=record-mark], img",
  navSection: "[data-slot=nav-section]",
  navMenu: "[data-slot=sidebar] nav",
  stackedRow: "[data-slot=stacked-row]",
};

export function createContext(options: ContextOptions): InspectContext {
  return {
    pageKind: options.pageKind,
    sidebar: options.sidebar,
    thresholds: { ...DEFAULT_THRESHOLDS, ...options.thresholds },
    patterns: { ...DEFAULT_PATTERNS, ...options.patterns },
    selectors: { ...DEFAULT_SELECTORS, ...options.selectors },
    ...(options.only === undefined ? {} : { only: options.only }),
    ...(options.scope === undefined ? {} : { scope: options.scope }),
  };
}
