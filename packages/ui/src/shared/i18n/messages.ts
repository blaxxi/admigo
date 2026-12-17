import type { NavGroupName } from "@/shared/config";
export const VALIDATION_CODES = [
  "required",
  "type",
  "format",
  "pattern",
  "enum",
  "minLength",
  "maxLength",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
  "minItems",
  "maxItems",
  "uniqueItems",
  "maxBytes",
  "fileType",
  "precision",
  "negative",
  "tooLarge",
  "exclusive",
  "requiredTogether",
  "maximumFrom",
  "minimumFrom",
  "custom",
] as const;

export type ValidationCode = (typeof VALIDATION_CODES)[number];

type Copy = { readonly title: string; readonly description: string };
type CopyWithAction = Copy & { readonly action: string };
type Outcome = {
  readonly pending: string;
  readonly success: string;
  readonly error: string;
  readonly unconfirmed: string;
};

type PeriodPresetKey =
  | "today"
  | "yesterday"
  | "week"
  | "7d"
  | "30d"
  | "90d"
  | "365d"
  | "month"
  | "last_month"
  | "year"
  | "all"
  | "custom";

export type AdmigoMessages = {
  readonly states: {
    readonly loading: { readonly announcement: string };
    readonly empty: { readonly action: string };
    readonly filtered: { readonly action: string };
    readonly network: CopyWithAction;
    readonly server: CopyWithAction;
    readonly forbidden: Copy;
    readonly notFound: CopyWithAction;
    readonly conflict: CopyWithAction;
    readonly unauthorized: CopyWithAction;
    readonly validation: Copy;
    readonly generic: Copy;
    readonly missingPage: CopyWithAction;
    readonly noResources: Copy;
  };
  readonly notifications: {
    readonly create: Outcome;
    readonly update: Outcome;
    readonly delete: Outcome;
    readonly progress: { readonly count: string; readonly percent: string };
    readonly toaster: { readonly region: string; readonly dismiss: string };
  };
  readonly validation: Readonly<Record<ValidationCode, string>>;
  readonly shell: {
    readonly editRecord: string;
    readonly favorites: string;
    readonly groups: Readonly<Record<NavGroupName, string>>;
    readonly showGroup: string;
    readonly hideGroup: string;
    readonly pin: string;
    readonly unpin: string;
    readonly searchHint: string;
    readonly shortcutsButton: string;
    readonly showViews: string;
    readonly hideViews: string;
    readonly skipToContent: string;
    readonly navigation: string;
    readonly sections: string;
    readonly toggleSidebar: string;
    readonly breadcrumbs: string;
    readonly recordTitle: string;
    readonly recordJoin: string;
    readonly recordActed: string;
    readonly edit: string;
    readonly account: string;
    readonly attribution: string;
    readonly attributionLink: string;
    readonly attributionPlain: string;
    readonly attributionLinkPlain: string;
    readonly signOut: string;
    readonly signOutFailed: string;
    readonly retrySignOut: string;
    readonly language: string;
    readonly hiddenCrumbs: string;
    readonly home: string;
    readonly newTab: string;
  };
  readonly appearance: {
    readonly aboutDescription: string;
    readonly website: string;
    readonly close: string;
    readonly title: string;
    readonly theme: string;
    readonly light: string;
    readonly dark: string;
    readonly system: string;
    readonly shortcuts: string;
    readonly about: string;
    readonly aboutVersion: string;
    readonly version: string;
  };
  readonly shortcuts: {
    readonly title: string;
    readonly description: string;
    readonly openSearch: string;
    readonly toggleSidebar: string;
    readonly showShortcuts: string;
    readonly moveInGrid: string;
    readonly showTable: string;
    readonly showBoard: string;
    readonly goTo: string;
  };
  readonly search: {
    readonly title: string;
    readonly placeholder: string;
    readonly recent: string;
    readonly goTo: string;
    readonly actions: string;
    readonly addTo: string;
    readonly darkTheme: string;
    readonly lightTheme: string;
    readonly typeMore: string;
    readonly noResults: string;
    readonly failed: string;
    readonly navigate: string;
    readonly open: string;
    readonly close: string;
    readonly unavailable: string;
    readonly retry: string;
  };
  readonly list: {
    readonly reorder: {
      readonly handle: string;
      readonly instructions: string;
      readonly picked: string;
      readonly over: string;
      readonly dropped: string;
      readonly canceled: string;
    };
    readonly allTab: string;
    readonly countOf: string;
    readonly pageMatches: string;
    readonly pageOnly: string;
    readonly missingView: string;
    readonly translations: string;
    readonly translationsOff: string;
    readonly count: string;
    readonly periods: string;
    readonly sum: string;
    readonly noMatches: string;
    readonly nothingYet: string;
    readonly selectAll: string;
    readonly selectRow: string;
    readonly hideColumn: string;
    readonly zonedColumn: string;
    readonly selected: string;
    readonly selectAllMatching: string;
    readonly allSelected: string;
    readonly clearSelection: string;
    readonly display: string;
    readonly groupBy: string;
    readonly noGrouping: string;
    readonly filter: string;
    readonly addFilter: string;
    readonly clearFilters: string;
    readonly sort: string;
    readonly sortActive: string;
    readonly sortBy: string;
    readonly direction: string;
    readonly moreViews: string;
    readonly viewsCurrent: string;
    readonly views: string;
    readonly range: string;
    readonly pageOf: string;
    readonly pageAt: string;
    readonly pageSlash: string;
    readonly rowsPerPage: string;
    readonly lastPage: string;
    readonly previousPage: string;
    readonly nextPage: string;
    readonly previous: string;
    readonly next: string;
    readonly loadMore: string;
    readonly sortAscending: string;
    readonly sortDescending: string;
    readonly columns: string;
    readonly cardProperties: string;
    readonly hiddenEmpty: string;
    readonly hiddenNoRoom: string;
    readonly hiddenToFit: string;
    readonly displayCrowded: string;
    readonly resetView: string;
    readonly loadFailed: string;
    readonly refreshFailed: string;
    readonly refreshFailedAt: string;
    readonly dropped: CopyWithAction;
    readonly droppedFilter: string;
    readonly droppedSearch: string;
    readonly search: string;
    readonly viewModified: string;
    readonly moreFilters: string;
    readonly moreFiltersShort: string;
    readonly filterRejected: string;
    readonly queryRejected: string;
    readonly newRecord: string;
    readonly newPlain: string;
    readonly quickCreate: string;
    readonly quickCreateHint: string;
    readonly moreActions: string;
    readonly layout: string;
    readonly boardBy: string;
    readonly boardWith: string;
    readonly boardColumns: string;
    readonly refresh: string;
    readonly updatedAt: string;
    readonly autoRefresh: string;
    readonly reset: string;
    readonly showChildren: string;
    readonly rowDetails: string;
    readonly moreFailed: string;
    readonly endOfList: string;
    readonly pastEnd: string;
    readonly firstPage: string;
  };
  readonly inlineEdit: {
    readonly hint: string;
    readonly saving: string;
    readonly saved: string;
    readonly failed: string;
    readonly failedWith: string;
  };
  readonly board: {
    readonly label: string;
    readonly moreItems: string;
    readonly readOnly: string;
    readonly empty: string;
    readonly moveFailed: string;
    readonly moveFailedWith: string;
    readonly instructions: string;
    readonly picked: string;
    readonly over: string;
    readonly dropped: string;
    readonly stayed: string;
    readonly canceled: string;
    readonly folded: string;
    readonly notAllowed: string;
    readonly moveTitle: string;
    readonly moveConfirm: string;
  };
  readonly views: {
    readonly archetype: {
      readonly table: string;
      readonly board: string;
      readonly gallery: string;
      readonly calendar: string;
      readonly timeline: string;
      readonly map: string;
      readonly feed: string;
      readonly directory: string;
      readonly lookup: string;
      readonly chart: string;
      readonly settings: string;
    };
    readonly saveFailed: string;
    readonly saveFailedWith: string;
    readonly change: string;
    readonly loadMore: string;
    readonly untitled: string;
    readonly gallery: {
      readonly label: string;
      readonly select: string;
      readonly noImage: string;
    };
    readonly selection: {
      readonly count: string;
      readonly clear: string;
    };
    readonly calendar: {
      readonly label: string;
      readonly previous: string;
      readonly next: string;
      readonly today: string;
      readonly more: string;
      readonly counts: string;
      readonly add: string;
      readonly instructions: string;
    };
    readonly timeline: {
      readonly label: string;
      readonly previous: string;
      readonly next: string;
      readonly range: string;
      readonly show: string;
      readonly bar: string;
      readonly instructions: string;
      readonly zoom: string;
      readonly days: string;
      readonly weeks: string;
      readonly months: string;
      readonly unassigned: string;
      readonly empty: string;
      readonly nearest: string;
      readonly partial: string;
    };
    readonly feed: {
      readonly label: string;
      readonly keys: string;
      readonly pick: string;
      readonly reply: string;
      readonly replyPlaceholder: string;
      readonly send: string;
      readonly read: string;
      readonly unread: string;
      readonly threadLabel: string;
    };
    readonly directory: {
      readonly label: string;
      readonly email: string;
      readonly call: string;
      readonly since: string;
    };
    readonly settings: {
      readonly label: string;
      readonly save: string;
      readonly add: string;
      readonly addPlain: string;
      readonly empty: string;
      readonly emptyPlain: string;
    };
    readonly lookup: {
      readonly label: string;
      readonly add: string;
      readonly placeholder: string;
      readonly delete: string;
      readonly addPlain: string;
      readonly placeholderPlain: string;
    };
    readonly open: string;
    readonly chart: {
      readonly label: string;
      readonly series: string;
    };
    readonly map: {
      readonly label: string;
      readonly cluster: string;
      readonly filterArea: string;
      readonly noPlace: string;
      readonly partial: string;
    };
  };
  readonly filters: {
    readonly label: string;
    readonly searchFields: string;
    readonly searchOperators: string;
    readonly searchOptions: string;
    readonly back: string;
    readonly apply: string;
    readonly empty: string;
    readonly loading: string;
    readonly searching: string;
    readonly partial: string;
    readonly remove: string;
    readonly valuePlaceholder: string;
    readonly selectPlaceholder: string;
    readonly noValue: string;
    readonly more: string;
    readonly operators: {
      readonly eq: string;
      readonly neq: string;
      readonly lt: string;
      readonly lte: string;
      readonly gt: string;
      readonly gte: string;
      readonly in: string;
      readonly notIn: string;
      readonly contains: string;
      readonly startsWith: string;
      readonly isNull: string;
      readonly hasAny: string;
      readonly hasAll: string;
      readonly hasNone: string;
      readonly within: string;
    };
    readonly unset: string;
    readonly custom: string;
    readonly boundsOrder: string;
  };
  readonly facet: {
    readonly all: string;
    readonly hide: string;
    readonly show: string;
    readonly search: string;
    readonly clear: string;
  };
  readonly form: {
    readonly choose: string;
    readonly moreOptions: string;
    readonly notAdded: string;
    readonly cancel: string;
    readonly create: string;
    readonly createRecord: string;
    readonly createNew: string;
    readonly createNewPlain: string;
    readonly createNamed: string;
    readonly moreFields: string;
    readonly save: string;
    readonly optional: string;
    readonly about: string;
    readonly uploadProgress: string;
    readonly steps: string;
    readonly step: string;
    readonly generate: string;
    readonly upload: string;
    readonly uploading: string;
    readonly dropFile: string;
    readonly dropImage: string;
    readonly chooseFile: string;
    readonly replaceFile: string;
    readonly removeFile: string;
    readonly suggested: string;
    readonly useSuggestion: string;
    readonly defaultValue: string;
    readonly resetDefault: string;
    readonly copyFrom: string;
    readonly write: string;
    readonly preview: string;
    readonly nothingToPreview: string;
    readonly formatting: string;
    readonly marks: {
      readonly bold: string;
      readonly italic: string;
      readonly heading: string;
      readonly bulletList: string;
      readonly orderedList: string;
    };
    readonly search: string;
    readonly options: string;
    readonly searchCountries: string;
    readonly searchTimeZones: string;
    readonly searchLocales: string;
    readonly country: string;
    readonly characters: string;
    readonly addValue: string;
    readonly summary: string;
    readonly changes: string;
    readonly checking: string;
    readonly checked: string;
    readonly uncheckable: string;
    readonly date: {
      readonly open: string;
      readonly openRange: string;
      readonly dialog: string;
      readonly day: string;
      readonly month: string;
      readonly monthName: string;
      readonly year: string;
      readonly today: string;
      readonly tomorrow: string;
      readonly yesterday: string;
      readonly weekAgo: string;
      readonly inWeek: string;
      readonly nextWeek: string;
      readonly nextMonth: string;
      readonly clear: string;
      readonly time: string;
      readonly hour: string;
      readonly minute: string;
      readonly period: string;
      readonly am: string;
      readonly pm: string;
      readonly previous: string;
      readonly next: string;
      readonly months: string;
      readonly years: string;
      readonly zone: string;
      readonly range: string;
      readonly notBefore: string;
      readonly notAfter: string;
      readonly order: string;
    };
    readonly color: {
      readonly open: string;
      readonly palette: string;
      readonly recent: string;
      readonly hex: string;
      readonly area: string;
      readonly hue: string;
      readonly eyeDropper: string;
      readonly copy: string;
      readonly copied: string;
      readonly format: string;
      readonly clear: string;
      readonly gray: string;
      readonly names: {
        readonly white: string;
        readonly black: string;
        readonly lightGray: string;
        readonly darkGray: string;
        readonly beige: string;
        readonly brown: string;
      };
      readonly light: string;
      readonly dark: string;
      readonly hues: {
        readonly red: string;
        readonly orange: string;
        readonly amber: string;
        readonly green: string;
        readonly teal: string;
        readonly blue: string;
        readonly violet: string;
        readonly pink: string;
      };
    };
    readonly unsaved: {
      readonly title: string;
      readonly body: string;
      readonly leave: string;
      readonly stay: string;
    };
    readonly sections: {
      readonly identity: string;
      readonly contact: string;
      readonly relations: string;
      readonly status: string;
      readonly dates: string;
      readonly statusAndDates: string;
      readonly amounts: string;
      readonly numbers: string;
      readonly entries: string;
      readonly more: string;
    };
    readonly removeItem: string;
    readonly checklist: {
      readonly filter: string;
      readonly selected: string;
      readonly selectedSome: string;
      readonly empty: string;
      readonly unavailable: string;
    };
    readonly pick: {
      readonly term: string;
      readonly search: string;
      readonly found: string;
      readonly selectAll: string;
      readonly clear: string;
      readonly add: string;
      readonly empty: string;
      readonly added: string;
      readonly failed: string;
    };
  };
  readonly actions: {
    readonly peek: string;
    readonly duplicate: string;
    readonly copyId: string;
    readonly idCopied: string;
    readonly row: string;
    readonly typeToConfirm: string;
    readonly done: string;
    readonly failed: string;
    readonly unconfirmed: string;
    readonly reload: string;
    readonly bulkSummary: string;
    readonly deleteMany: string;
    readonly deleteManyTitle: string;
    readonly deleteManyBody: string;
    readonly tooMany: string;
    readonly move: string;
    readonly moveTitle: string;
    readonly moveBody: string;
    readonly moveConfirm: string;
    readonly moreSteps: string;
    readonly stepTo: string;
    readonly stepBack: string;
    readonly result: string;
    readonly copyResult: string;
    readonly openResult: string;
    readonly resultCopied: string;
    readonly resultOnce: string;
    readonly resultDone: string;
    readonly close: string;
    readonly previewing: string;
    readonly reorderFailed: string;
    readonly moveUp: string;
    readonly moveDown: string;
    readonly guard: {
      readonly review: string;
      readonly back: string;
      readonly confirm: string;
      readonly stale: string;
      readonly ambiguous: string;
      readonly locked: string;
      readonly found: string;
      readonly mismatch: string;
      readonly unchecked: string;
    };
  };
  readonly record: {
    readonly showMore: string;
    readonly showLess: string;
    readonly nothingYet: string;
    readonly progress: string;
    readonly stepDone: string;
    readonly stepCurrent: string;
    readonly stepDateFrom: string;
    readonly sections: string;
    readonly tellApart: string;
    readonly overview: string;
    readonly details: string;
    readonly timeline: string;
    readonly showEmpty: string;
    readonly hideEmpty: string;
    readonly showAll: string;
    readonly viewAll: string;
    readonly nested: string;
    readonly edit: string;
    readonly more: string;
    readonly actionBar: string;
    readonly copyLink: string;
    readonly linkCopied: string;
    readonly delete: string;
    readonly deleteTitle: string;
    readonly deleteBody: string;
    readonly position: string;
    readonly previous: string;
    readonly next: string;
    readonly openPage: string;
    readonly close: string;
    readonly preview: string;
    readonly copyId: string;
    readonly subtotal: string;
    readonly total: string;
    readonly net: string;
    readonly lineTotal: string;
    readonly contact: string;
    readonly metadata: string;
    readonly lifetime: string;
    readonly average: string;
    readonly scoped: string;
    readonly relationActed: string;
    readonly relationRole: string;
    readonly method: string;
    readonly openList: string;
    readonly reveal: string;
    readonly addItem: string;
    readonly addItemPlain: string;
    readonly itemOff: string;
    readonly turnOn: string;
    readonly turnOff: string;
    readonly turnedOn: string;
    readonly turnedOff: string;
    readonly catalog: {
      readonly actions: string;
      readonly enable: string;
      readonly edit: string;
      readonly disable: string;
      readonly enableTitle: string;
      readonly editTitle: string;
      readonly disableTitle: string;
      readonly save: string;
      readonly enabled: string;
      readonly saved: string;
      readonly disabled: string;
      readonly alreadyOff: string;
    };
  };
  readonly documents: {
    readonly keysLocked: string;
    readonly chooseKeys: string;
    readonly discard: string;
    readonly yes: string;
    readonly no: string;
  };
  readonly cells: {
    readonly progress: string;
    readonly copy: string;
    readonly collapse: string;
    readonly expand: string;
    readonly empty: string;
    readonly yes: string;
    readonly no: string;
    readonly any: string;
    readonly copied: string;
    readonly peek: string;
  };
  readonly content: {
    readonly openImage: string;
    readonly language: string;
    readonly current: string;
    readonly fallback: string;
    readonly progress: string;
    readonly filled: string;
    readonly missing: string;
    readonly outdated: string;
    readonly review: string;
    readonly outdatedNote: string;
    readonly reviewNote: string;
    readonly placeholdersMissing: string;
    readonly placeholdersExtra: string;
    readonly translate: string;
    readonly translateOff: string;
    readonly translateFailed: string;
    readonly sideBySide: string;
    readonly copyFrom: string;
    readonly sourceInput: string;
    readonly count: string;
    readonly column: string;
    readonly missingCell: string;
    readonly matched: string;
  };
  readonly lists: {
    readonly all: string;
    readonly opens: string;
    readonly add: string;
    readonly remove: string;
    readonly move: string;
    readonly moveUp: string;
    readonly moveDown: string;
    readonly part: string;
    readonly instructions: string;
    readonly picked: string;
    readonly moved: string;
    readonly dropped: string;
    readonly canceled: string;
    readonly none: string;
    readonly more: string;
  };
  readonly gallery: {
    readonly open: string;
    readonly openOne: string;
    readonly lightbox: string;
    readonly carousel: string;
    readonly slide: string;
    readonly slideLabel: string;
    readonly previous: string;
    readonly next: string;
    readonly close: string;
    readonly drop: string;
    readonly browse: string;
    readonly types: string;
    readonly uploading: string;
    readonly failed: string;
    readonly retry: string;
    readonly cancel: string;
    readonly remove: string;
    readonly removeTitle: string;
    readonly removeBody: string;
    readonly removeConfirm: string;
    readonly removed: string;
    readonly removeFailed: string;
    readonly reordered: string;
    readonly reorderFailed: string;
    readonly move: string;
    readonly instructions: string;
    readonly picked: string;
    readonly moved: string;
    readonly dropped: string;
    readonly canceled: string;
    readonly empty: string;
    readonly add: string;
    readonly notImage: string;
    readonly formHint: string;
    readonly savesHint: string;
  };
  readonly links: {
    readonly add: string;
    readonly remove: string;
    readonly attached: string;
    readonly detached: string;
    readonly failed: string;
    readonly empty: string;
    readonly choose: string;
    readonly formHint: string;
  };
  readonly jobs: {
    readonly running: string;
    readonly done: string;
    readonly failed: string;
    readonly started: string;
  };
  readonly feed: {
    readonly placeholder: string;
    readonly placeholderPlain: string;
    readonly send: string;
    readonly sendPlain: string;
    readonly earlier: string;
  };
  readonly tenant: {
    readonly loading: string;
    readonly none: string;
    readonly noneHint: string;
    readonly switchTo: string;
  };
  readonly permissions: {
    readonly denied: string;
  };
  readonly secrets: {
    readonly title: string;
    readonly titlePlain: string;
    readonly body: string;
    readonly label: string;
    readonly copy: string;
    readonly copied: string;
    readonly done: string;
  };
  readonly auth: {
    readonly signIn: {
      readonly title: string;
      readonly lead: {
        readonly email: string;
        readonly username: string;
        readonly apiKey: string;
        readonly provider: string;
        readonly sso: string;
        readonly choice: string;
        readonly identifierEmail: string;
        readonly identifierUsername: string;
        readonly secret: string;
      };
      readonly documentTitle: string;
      readonly email: string;
      readonly username: string;
      readonly password: string;
      readonly showPassword: string;
      readonly hidePassword: string;
      readonly remember: string;
      readonly submit: string;
      readonly submitting: string;
      readonly apiKey: string;
      readonly apiKeyHint: string;
      readonly apiKeySubmit: string;
      readonly provider: string;
      readonly providerFallback: string;
      readonly forgot: string;
      readonly next: string;
      readonly or: string;
      readonly option: {
        readonly email: string;
        readonly username: string;
        readonly apiKey: string;
      };
      readonly back: string;
      readonly change: string;
      readonly changeEmail: string;
      readonly changeUsername: string;
      readonly required: {
        readonly email: string;
        readonly username: string;
        readonly password: string;
        readonly apiKey: string;
      };
    };
    readonly failure: {
      readonly invalid: string;
      readonly invalidUsername: string;
      readonly invalidKey: string;
      readonly locked: string;
      readonly throttled: string;
      readonly network: string;
      readonly popup: string;
      readonly unknown: string;
    };
    readonly callback: {
      readonly pending: string;
      readonly failedTitle: string;
      readonly failedDescription: string;
      readonly retry: string;
    };
    readonly reauth: {
      readonly title: string;
      readonly description: string;
      readonly signOut: string;
    };
    readonly ended: {
      readonly title: string;
      readonly description: string;
      readonly action: string;
      readonly externalTitle: string;
      readonly externalDescription: string;
      readonly reload: string;
    };
    readonly checking: string;
  };
  readonly dashboard: {
    readonly title: string;
    readonly today: string;
    readonly yesterday: string;
    readonly attention: string;
    readonly calm: string;
    readonly allClear: string;
    readonly alert: { readonly critical: string; readonly warning: string };
    readonly overview: string;
    readonly period: {
      readonly label: string;
      readonly presets: Readonly<Record<PeriodPresetKey, string>>;
      readonly short: Readonly<Record<PeriodPresetKey, string>>;
      readonly versus: string;
      readonly zone: string;
    };
    readonly granularity: {
      readonly label: string;
      readonly auto: string;
      readonly day: string;
      readonly week: string;
      readonly month: string;
    };
    readonly comparison: {
      readonly label: string;
      readonly previous: string;
      readonly year: string;
      readonly none: string;
      readonly short: {
        readonly previous: string;
        readonly year: string;
        readonly none: string;
      };
      readonly summary: { readonly previous: string; readonly year: string };
    };
    readonly previous: string;
    readonly tiles: {
      readonly count: string;
      readonly sum: string;
      readonly average: string;
      readonly status: string;
    };
    readonly statusMeta: string;
    readonly allTime: string;
    readonly top: string;
    readonly rank: string;
    readonly failed: string;
    readonly retry: string;
  };
  readonly chart: {
    readonly role: string;
    readonly summary: string;
    readonly point: string;
    readonly value: string;
    readonly compared: string;
    readonly legend: string;
    readonly week: string;
    readonly versus: string;
    readonly previous: string;
    readonly empty: string;
    readonly failed: string;
    readonly retry: string;
    readonly trend: string;
    readonly reference: string;
    readonly referenceAt: string;
    readonly noValue: string;
  };
  readonly metrics: {
    readonly label: string;
    readonly collapse: string;
    readonly expand: string;
    readonly thisPage: string;
    readonly thisPageHint: string;
    readonly added: string;
    readonly addedEvent: string;
    readonly trend: string;
    readonly breakdown: string;
    readonly more: string;
    readonly segment: string;
    readonly sum: string;
    readonly sumWindow: string;
    readonly average: string;
    readonly allMatching: string;
    readonly shown: string;
    readonly versus: string;
    readonly overdue: string;
    readonly overdueMeta: string;
    readonly noImage: string;
    readonly noImageMeta: string;
    readonly filterMeta: string;
    readonly failed: string;
    readonly retry: string;
  };
  readonly keyNumbers: {
    readonly label: string;
    readonly countMeta: string;
    readonly countAll: string;
    readonly trend: string;
    readonly sum: string;
    readonly sumMeta: string;
    readonly latest: string;
    readonly latestField: string;
    readonly latestMeta: string;
  };
  readonly widgets: {
    readonly empty: string;
    readonly topBy: string;
    readonly funnel: string;
    readonly reached: string;
    readonly fromFirst: string;
    readonly dropped: string;
    readonly workload: string;
    readonly overdue: string;
    readonly open: string;
    readonly unassigned: string;
    readonly workloadRow: string;
    readonly dueSoon: string;
    readonly dueOverdue: string;
    readonly dueToday: string;
    readonly dueWeek: string;
    readonly dueLater: string;
    readonly nothingDue: string;
    readonly latest: string;
    readonly viewAll: string;
    readonly map: string;
    readonly mapEmpty: string;
    readonly updated: string;
    readonly ofStep: string;
    readonly overall: string;
    readonly name: string;
    readonly value: string;
    readonly detail: string;
    readonly unsupported: string;
    readonly total: string;
    readonly status: string;
    readonly data: string;
    readonly ofTotal: string;
  };
  readonly blocks: {
    readonly unknown: string;
    readonly empty: string;
    readonly none: string;
    readonly details: string;
    readonly versus: string;
    readonly delta: { readonly new: string; readonly points: string };
    readonly tone: { readonly warning: string; readonly danger: string };
    readonly changed: { readonly title: string; readonly body: string; readonly accept: string };
    readonly image: { readonly failed: string; readonly refresh: string };
    readonly fields: {
      readonly included: string;
      readonly selected: string;
      readonly selectedOptional: string;
      readonly clear: string;
      readonly onlyIncluded: string;
      readonly none: string;
      readonly search: string;
      readonly searchHint: string;
      readonly noMatch: string;
      readonly clearSearch: string;
      readonly requiredBy: string;
    };
  };
};

export interface MessageTree {
  readonly [key: string]: string | MessageTree;
}

export interface AppMessages {
  readonly resources?: Readonly<
    Record<
      string,
      {
        readonly label?: string;
        readonly label_one?: string;
        readonly label_inline?: string;
        readonly fields?: Readonly<Record<string, string>>;
        readonly enums?: Readonly<Record<string, Readonly<Record<string, string>>>>;
        readonly relations?: Readonly<Record<string, string>>;
      }
    >
  >;
  readonly operations?: Readonly<Record<string, { readonly label?: string }>>;
  readonly custom?: MessageTree;
}

export type DeepPartial<T> = {
  readonly [K in keyof T]?: T[K] extends string ? string : DeepPartial<T[K]>;
};

export interface LocaleOverrides {
  readonly admigo?: DeepPartial<AdmigoMessages>;
  readonly app?: AppMessages;
}

export interface I18nConfig {
  readonly defaultLocale?: string;
  readonly locales?: readonly string[];
  readonly locale?: string;
  readonly currency?: string;
  readonly phoneCountry?: string;
  readonly preferredCountries?: readonly string[];
  readonly overrides?: Readonly<Record<string, LocaleOverrides>>;
}
