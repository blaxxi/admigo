import { ActionDef, Admin, AdminError, AggregateBucket, AggregateRequest, FieldDef, Id, OperationDef, Query, ResourceDef, createAdmin } from "@admigo/core";
import { ComponentType, MouseEventHandler, ReactElement, ReactNode, RefObject } from "react";
interface PasswordForm {
  readonly identifier?: "email" | "username";
  readonly fields?: {
    readonly identifier?: string;
    readonly password?: string;
  };
  readonly remember?: string;
  readonly forgot?: string;
  readonly maxLength?: CredentialLimits;
}
interface RememberOption {
  readonly days: number;
}
interface CredentialLimits {
  readonly identifier?: number;
  readonly password?: number;
}
interface AuthUser {
  readonly id?: string | number;
  readonly name: string;
  readonly email?: string;
  readonly role?: string;
  readonly avatarUrl?: string;
}
type SignInOption = {
  readonly kind: "password";
  readonly identifier: "email" | "username";
  readonly remember: boolean;
  readonly forgot?: string;
  readonly maxLength?: CredentialLimits;
} | {
  readonly kind: "apiKey";
  readonly remember?: boolean;
} | {
  readonly kind: "redirect";
  readonly provider?: string;
};
interface ExternalSignIn {
  readonly kind: "external";
  readonly signOutUrl?: string;
  readonly label?: string;
  readonly ended?: {
    readonly title?: string;
    readonly description?: string;
  };
}
type SignInMethod = SignInOption | {
  readonly kind: "choice";
  readonly options: readonly SignInOption[];
} | ExternalSignIn;
type SignInInput = {
  readonly kind: "password";
  readonly identifier: string;
  readonly password: string;
  readonly remember?: boolean;
  readonly extra?: Readonly<Record<string, string>>;
} | {
  readonly kind: "apiKey";
  readonly key: string;
  readonly remember?: boolean;
} | {
  readonly kind: "redirect";
  readonly returnTo: string;
  readonly callbackUrl: string;
  readonly popup?: boolean;
  readonly provider?: string;
};
type RequestValues = Readonly<Record<string, string>>;
interface AuthMechanism {
  readonly method: SignInMethod;
  readonly credentials?: RequestCredentials;
  readonly login: (input: SignInInput) => Promise<void>;
  readonly logout: () => Promise<void>;
  readonly currentUser: () => Promise<AuthUser | undefined>;
  readonly headers: () => Promise<RequestValues>;
  readonly query: () => Promise<RequestValues>;
  readonly refresh: (error: AdminError) => Promise<boolean>;
  readonly completeLogin?: (callbackUrl: string) => Promise<string>;
}
type TokenStorage = "memory" | "session" | "local";
interface UserSource {
  readonly url: string;
  readonly path?: string;
  readonly map?: (raw: unknown) => AuthUser | undefined;
}
interface Endpoints {
  readonly baseUrl: string;
  readonly fetch?: typeof fetch;
}
interface SessionAuthConfig extends Endpoints, PasswordForm {
  readonly kind: "session";
  readonly preset?: "sanctum" | "betterAuth";
  readonly login?: string;
  readonly logout?: string;
  readonly logoutMethod?: "POST" | "DELETE";
  readonly me?: string | UserSource;
  readonly csrf?: {
    readonly url?: string;
    readonly cookie: string;
    readonly header: string;
    readonly expiredStatus?: number;
  } | false;
}
interface TokenRedirect {
  readonly start: string;
  readonly providers?: readonly string[];
  readonly token?: string;
  readonly query?: Readonly<Record<string, string>>;
}
interface TokenRemember extends RememberOption {
  readonly field?: string;
}
interface TokenAuthConfig extends Endpoints, Omit<PasswordForm, "remember"> {
  readonly kind: "token";
  readonly remember?: string | TokenRemember;
  readonly login?: string;
  readonly redirect?: TokenRedirect;
  readonly refresh?: string;
  readonly logout?: string;
  readonly logoutMethod?: "POST" | "DELETE";
  readonly me: string | UserSource;
  readonly tokens?: {
    readonly access?: string;
    readonly refresh?: string;
    readonly expiresIn?: string;
  };
  readonly scheme?: string;
  readonly storage?: TokenStorage;
}
interface BasicAuthConfig extends Endpoints {
  readonly kind: "basic";
  readonly me: string | UserSource;
  readonly forgot?: string;
  readonly storage?: TokenStorage;
  readonly remember?: RememberOption;
}
interface ApiKeyAuthConfig extends Endpoints {
  readonly kind: "apiKey";
  readonly me: string | UserSource;
  readonly name: string;
  readonly in?: "header" | "query";
  readonly prefix?: string;
  readonly storage?: TokenStorage;
  readonly remember?: RememberOption;
}
interface OidcAuthConfig {
  readonly kind: "oidc";
  readonly issuer: string;
  readonly clientId: string;
  readonly scope?: string;
  readonly provider?: string;
  readonly me?: "claims" | "userinfo" | UserSource;
  readonly storage?: TokenStorage;
  readonly endSession?: boolean;
  readonly fetch?: typeof fetch;
}
interface GatewayAuthConfig extends Endpoints, Omit<ExternalSignIn, "kind"> {
  readonly kind: "gateway";
  readonly me: string | UserSource;
}
type AuthConfig = SessionAuthConfig | TokenAuthConfig | BasicAuthConfig | ApiKeyAuthConfig | OidcAuthConfig | GatewayAuthConfig;
type AuthChoice = readonly [AuthConfig | AuthMechanism, ...(AuthConfig | AuthMechanism)[]];
export declare function createAuth(config: AuthConfig | AuthChoice): AuthMechanism;
declare const LIST_ARCHETYPES: readonly ["table", "board", "gallery", "calendar", "timeline", "map", "feed", "directory", "lookup", "chart", "settings"];
interface ScopeSetting {
  readonly field: string;
  readonly default?: string | number | boolean;
}
type ListArchetype = (typeof LIST_ARCHETYPES)[number];
declare const RECORD_SHAPES: readonly ["standard", "document", "profile", "ticket", "asset"];
type RecordShape = (typeof RECORD_SHAPES)[number];
type MoneyScale = "minor" | "decimal";
type MoneySign = "auto" | "always";
interface MoneyOptions {
  readonly display?: "symbol" | "narrowSymbol" | "code" | "name";
  readonly grouping?: boolean;
  readonly digits?: number;
  readonly sign?: MoneySign;
}
type DateInput = Date | string | number;
declare const VALIDATION_CODES: readonly ["required", "type", "format", "pattern", "enum", "minLength", "maxLength", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "multipleOf", "minItems", "maxItems", "uniqueItems", "maxBytes", "fileType", "precision", "negative", "tooLarge", "exclusive", "requiredTogether", "maximumFrom", "minimumFrom", "custom"];
type ValidationCode = (typeof VALIDATION_CODES)[number];
type Copy = {
  readonly title: string;
  readonly description: string;
};
type CopyWithAction = Copy & {
  readonly action: string;
};
type Outcome = {
  readonly pending: string;
  readonly success: string;
  readonly error: string;
  readonly unconfirmed: string;
};
type PeriodPresetKey = "today" | "yesterday" | "week" | "7d" | "30d" | "90d" | "365d" | "month" | "last_month" | "year" | "all" | "custom";
type AdmigoMessages = {
  readonly states: {
    readonly loading: {
      readonly announcement: string;
    };
    readonly empty: {
      readonly action: string;
    };
    readonly filtered: {
      readonly action: string;
    };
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
    readonly progress: {
      readonly count: string;
      readonly percent: string;
    };
    readonly toaster: {
      readonly region: string;
      readonly dismiss: string;
    };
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
    readonly alert: {
      readonly critical: string;
      readonly warning: string;
    };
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
      readonly summary: {
        readonly previous: string;
        readonly year: string;
      };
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
    readonly delta: {
      readonly new: string;
      readonly points: string;
    };
    readonly tone: {
      readonly warning: string;
      readonly danger: string;
    };
    readonly changed: {
      readonly title: string;
      readonly body: string;
      readonly accept: string;
    };
    readonly image: {
      readonly failed: string;
      readonly refresh: string;
    };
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
interface MessageTree {
  readonly [key: string]: string | MessageTree;
}
interface AppMessages {
  readonly resources?: Readonly<Record<string, {
    readonly label?: string;
    readonly label_one?: string;
    readonly label_inline?: string;
    readonly fields?: Readonly<Record<string, string>>;
    readonly enums?: Readonly<Record<string, Readonly<Record<string, string>>>>;
    readonly relations?: Readonly<Record<string, string>>;
  }>>;
  readonly operations?: Readonly<Record<string, {
    readonly label?: string;
  }>>;
  readonly custom?: MessageTree;
}
type DeepPartial<T> = { readonly [K in keyof T]?: T[K] extends string ? string : DeepPartial<T[K]>; };
interface LocaleOverrides {
  readonly admigo?: DeepPartial<AdmigoMessages>;
  readonly app?: AppMessages;
}
interface I18nConfig {
  readonly defaultLocale?: string;
  readonly locales?: readonly string[];
  readonly locale?: string;
  readonly currency?: string;
  readonly phoneCountry?: string;
  readonly preferredCountries?: readonly string[];
  readonly overrides?: Readonly<Record<string, LocaleOverrides>>;
}
type FormIssue = Parameters<NonNullable<NonNullable<Parameters<typeof createAdmin>[1]>["formatIssue"]>>[0];
export declare function formatIssue(issue: FormIssue): string;
interface FormatOptions {
  readonly locale?: string;
  readonly date?: string;
  readonly dateTime?: string;
  readonly hour12?: boolean;
  readonly currency?: string;
  readonly currencyDisplay?: MoneyOptions["display"];
  readonly numberGrouping?: boolean;
  readonly timeZone?: string;
}
type FormatSetting = "browser" | FormatOptions;
interface UiLocale {
  readonly locale: string;
  readonly locales: readonly string[];
  readonly setLocale: (locale: string) => void;
}
export declare function useUiLocale(): UiLocale;
interface AppFormat {
  readonly locale: string;
  readonly currency: string;
  readonly timeZone: string;
  readonly number: (value: number, options?: {
    readonly digits?: number;
  }) => string;
  readonly money: (value: number | string, options?: {
    readonly currency?: string;
    readonly digits?: number | "exact";
    readonly scale?: MoneyScale;
    readonly exponent?: number;
    readonly sign?: MoneySign;
  }) => string;
  readonly percent: (share: number, options?: {
    readonly digits?: number;
  }) => string;
  readonly duration: (ms: number, options?: {
    readonly style?: "precise";
    readonly spaced?: boolean;
  }) => string;
  readonly date: (value: DateInput, options?: {
    readonly style?: "day";
  }) => string;
  readonly dateTime: (value: DateInput, options?: {
    readonly seconds?: boolean;
  }) => string;
  readonly relative: (value: DateInput, options?: Date | {
    readonly now?: Date;
    readonly style?: "strict";
    readonly suffix?: boolean;
  }) => string;
}
declare function useAppFormat(): AppFormat;
interface ToastOptions {
  readonly description?: string;
}
declare const pageToast: {
  success: (title: string, options?: ToastOptions) => void;
  error: (title: string, options?: ToastOptions) => void;
  warning: (title: string, options?: ToastOptions) => void;
  info: (title: string, options?: ToastOptions) => void;
};
interface ShortcutOptions {
  readonly label?: string;
  readonly enabled?: boolean;
}
export declare function useShortcut(keys: string, handler: (event: KeyboardEvent) => void, options?: ShortcutOptions): void;
declare const PERIOD_PRESETS: readonly ["today", "yesterday", "week", "7d", "30d", "90d", "365d", "month", "last_month", "year", "all", "custom"];
type PeriodPreset = (typeof PERIOD_PRESETS)[number];
declare const PERIOD_COMPARES: readonly ["previous", "year", "none"];
type PeriodCompare = (typeof PERIOD_COMPARES)[number];
type PeriodChoice = {
  readonly preset: Exclude<PeriodPreset, "custom">;
  readonly compare: PeriodCompare;
} | {
  readonly preset: "custom";
  readonly from: string;
  readonly to: string;
  readonly compare: PeriodCompare;
};
interface SeriesPoint {
  readonly key: string;
  readonly current: number;
  readonly previous: number;
}
type ImagePolicy = "block" | "link" | "same-origin" | "inline" | {
  readonly allow: readonly string[];
};
interface DashboardSettings {
  readonly primary?: string;
  readonly period?: PeriodPreset;
  readonly presets?: readonly PeriodPreset[];
  readonly compare?: PeriodCompare;
}
type SectionRender = "facts" | "table" | "list";
interface OperationSectionSource {
  readonly operation: string;
  readonly render?: SectionRender;
  readonly path?: string;
  readonly label?: string;
  readonly columns?: readonly string[];
  readonly showEmpty?: boolean;
  readonly empty?: {
    readonly title?: string;
    readonly description?: string;
  };
}
interface LifecycleTimelineSetting {
  readonly steps?: readonly string[];
  readonly historyField?: string;
  readonly toField?: string;
  readonly atField?: string;
  readonly fallbacks?: Readonly<Record<string, string>>;
}
type Rule = NonNullable<FieldDef["visibleWhen"]>;
type ThreadBadge = {
  readonly when?: Rule;
  readonly label: string;
  readonly field?: never;
} | {
  readonly when?: Rule;
  readonly field: string;
  readonly label?: never;
};
interface ThreadSettings {
  readonly align?: {
    readonly by: string;
    readonly end: string | readonly string[];
  };
  readonly badges?: readonly ThreadBadge[];
  readonly meta?: readonly string[];
  readonly link?: Exclude<NonNullable<FieldDef["link"]>, string>;
  readonly pageSize?: number;
  readonly items?: string;
  readonly description?: string;
}
type ThreadsSettings = Readonly<Record<string, ThreadSettings | false>>;
type Row$18 = Readonly<Record<string, unknown>>;
interface FieldChange {
  readonly field: FieldDef;
  readonly label: string;
  readonly before: unknown;
  readonly after: unknown;
}
interface AfterSave {
  readonly to?: "record" | "list" | (string & {});
  readonly path?: string | ((record: Row$18) => string | undefined);
  readonly id?: (record: Row$18) => Id | null | undefined;
  readonly filters?: (record: Row$18) => Query["filters"];
}
type FormValues = Readonly<Record<string, unknown>>;
type FormPreview = {
  readonly title?: string;
  readonly render: (values: FormValues) => ReactNode;
} | {
  readonly title?: string;
  readonly resource: string;
  readonly filters: (values: FormValues) => Query["filters"] | undefined;
  readonly limit?: number;
};
interface FormNotice {
  readonly when: NonNullable<FieldDef["visibleWhen"]>;
  readonly title: string;
  readonly body?: string;
  readonly tone?: "info" | "warning" | "destructive";
  readonly blocksSubmit?: boolean;
}
interface FormStepCopy {
  readonly title?: string;
  readonly description?: string;
  readonly submit?: string;
  readonly submitting?: string;
  readonly uploading?: string;
  readonly done?: string;
}
interface FormCopy {
  readonly create?: FormStepCopy & {
    readonly label?: string;
  };
  readonly edit?: FormStepCopy;
  readonly invalid?: string;
}
interface CreateFormContext {
  readonly filters: Query["filters"];
  readonly values: FormValues;
  readonly close: () => void;
}
interface CreateFormSlot {
  readonly render: (context: CreateFormContext) => ReactNode;
}
interface FormSettings {
  readonly copy?: FormCopy;
  readonly preview?: FormPreview;
  readonly aside?: (context: {
    readonly values: FormValues;
    readonly record: Readonly<Record<string, unknown>> | undefined;
  }) => ReactNode;
  readonly notices?: readonly FormNotice[];
  readonly autosave?: boolean;
  readonly describeChange?: (changes: readonly FieldChange[]) => string;
  readonly afterSave?: AfterSave;
  readonly create?: "dialog" | "page" | CreateFormSlot;
  readonly edit?: "dialog" | "page";
  readonly open?: "record" | "edit";
  readonly prefill?: readonly string[];
  readonly sections?: OperationDef["sections"];
  readonly layout?: "sections" | "steps";
  readonly optionalMark?: boolean;
  readonly submitWhen?: OperationDef["submitWhen"];
  readonly oneOf?: readonly {
    readonly label: string;
    readonly control?: "select" | "segmented" | "radio";
    readonly options: readonly {
      readonly label: string;
      readonly fields: readonly string[];
    }[];
  }[];
}
interface PickDisplay {
  readonly option?: (row: unknown) => ReactNode;
}
type PickSettings = Readonly<Record<string, PickDisplay>>;
interface DocumentSetting {
  readonly poll?: number | false;
}
type DocumentSettings = Readonly<Record<string, DocumentSetting>>;
type MetricFilter = Query["filters"][number];
type MetricPolarity = "up-good" | "down-good" | "neutral";
type ListMeta = Readonly<Record<string, unknown>>;
type MetaTone = "info" | "success" | "warning" | "error";
interface ListBannerContent {
  readonly tone: MetaTone;
  readonly title: string;
  readonly description?: string;
  readonly action?: ReactNode;
}
type ListBannerRule = (meta: ListMeta) => ListBannerContent | undefined;
type BannerSettings = Readonly<Record<string, ListBannerRule>>;
type MetricLine = string | (Readonly<Partial<Record<Intl.LDMLPluralRule, string>>> & {
  readonly other: string;
});
type MetricZero = string | {
  readonly text: string;
  readonly tone?: MetaTone;
  readonly when?: Rule;
};
type BandMetric = {
  readonly kind: "count";
  readonly label?: string;
  readonly time?: string;
  readonly line?: MetricLine;
} | {
  readonly kind: "breakdown";
  readonly field: string;
  readonly label?: string;
  readonly line?: MetricLine;
} | {
  readonly kind: "value";
  readonly metric: `sum:${string}` | `average:${string}`;
  readonly label?: string;
  readonly time?: string;
  readonly polarity?: MetricPolarity;
  readonly name?: string;
  readonly line?: MetricLine;
} | {
  readonly kind: "filter";
  readonly label: string;
  readonly filters: readonly MetricFilter[];
  readonly each?: string;
  readonly where?: Rule;
  readonly hint?: string;
  readonly counts?: Readonly<Record<string, Rule>>;
  readonly polarity?: MetricPolarity;
  readonly name?: string;
  readonly zero?: MetricZero;
  readonly line?: MetricLine;
  readonly tone?: MetaTone;
} | {
  readonly kind: "meta";
  readonly label: string;
  readonly value: string | ((meta: ListMeta) => number | undefined);
  readonly hint?: (meta: ListMeta) => string | undefined;
  readonly tone?: MetaTone | ((value: number, meta: ListMeta) => MetaTone | undefined);
  readonly line?: MetricLine;
} | {
  readonly kind: "custom";
  readonly label: string;
  readonly render: (scope: {
    readonly filters: readonly MetricFilter[];
    readonly search?: string;
  }) => ReactNode;
};
type MetricsSettings = Readonly<Record<string, readonly BandMetric[] | boolean>>;
declare const RESOURCE_ICON_NAMES: readonly ["invitation", "member", "people", "customer", "driver", "task", "project", "comment", "activity", "organization", "plan", "usage", "order", "product", "category", "payment", "tag", "key", "image", "file", "color", "network", "server", "security", "job", "vehicle", "shipment", "trip", "route", "stop", "depot", "region", "incident", "maintenance", "notification", "calendar", "approval"];
type ResourceIconName = (typeof RESOURCE_ICON_NAMES)[number];
type KindFilterOp = Query["filters"][number]["op"];
type Row$17 = Readonly<Record<string, unknown>>;
interface KindContext {
  readonly resource: string | undefined;
}
interface KindFormat extends KindContext, AppFormat {
  readonly country: string;
}
interface KindValueProps<V> {
  readonly value: V;
  readonly text: string;
  readonly field: FieldDef;
  readonly resource: ResourceDef;
  readonly record: Row$17;
  readonly format: KindFormat;
}
interface KindOption {
  readonly value: string;
  readonly label: string;
}
interface KindInputProps<V> {
  readonly id: string;
  readonly value: V | null;
  readonly field: FieldDef;
  readonly label: string;
  readonly options: readonly KindOption[];
  readonly invalid: boolean;
  readonly describedBy: string | undefined;
  readonly compact: boolean;
  readonly inline: boolean;
  readonly format: KindFormat;
  readonly values: Readonly<Record<string, unknown>>;
  readonly onChange: (value: V | null) => void;
  readonly onBlur: () => void;
}
interface KindFilterProps<V> {
  readonly value: V | undefined;
  readonly operator: KindFilterOp;
  readonly field: FieldDef;
  readonly format: KindFormat;
  readonly onChange: (value: V | undefined) => void;
  readonly onCommit: (value: V) => void;
}
type KindIcon = ComponentType<{
  readonly className?: string;
}>;
interface KindDefinition<V> {
  readonly name: string;
  readonly parse: (value: unknown) => V | undefined;
  readonly text: (value: V, field: FieldDef, format: KindFormat) => string;
  readonly match?: (field: FieldDef, context: KindContext) => boolean;
  readonly icon?: KindIcon;
  readonly cell?: ComponentType<KindValueProps<V>>;
  readonly value?: ComponentType<KindValueProps<V>>;
  readonly input?: ComponentType<KindInputProps<V>>;
  readonly validate?: (value: V | null, field: FieldDef, format: KindFormat) => string | undefined;
  readonly filter?: {
    readonly operators?: readonly KindFilterOp[];
    readonly input?: ComponentType<KindFilterProps<V>>;
  };
}
interface FieldKind {
  readonly name: string;
}
type ItemLink = Exclude<NonNullable<FieldDef["link"]>, string>;
interface ItemTemplatePart {
  readonly text: string;
  readonly when: Rule;
}
type ItemTemplate = string | readonly (string | ItemTemplatePart)[];
type ObjectListVariant = "chips" | "cards" | "disclosure" | "numbered";
interface ObjectListItem {
  readonly title?: ItemTemplate;
  readonly secondary?: ItemTemplate;
  readonly image?: string;
  readonly quote?: ItemTemplate;
  readonly meta?: ItemTemplate;
  readonly marker?: string;
  readonly link?: string | ItemLink;
  readonly links?: readonly ItemLink[];
}
interface SiteSetting {
  readonly domain: (value: unknown) => string | undefined;
}
type FaviconProvider = "google" | ((domain: string) => string);
interface FieldDisplay {
  readonly kind?: string | false;
  readonly site?: SiteSetting | false;
  readonly fit?: "contain" | "cover";
  readonly as?: "text" | "chip" | "quote" | "table" | ObjectListVariant;
  readonly item?: ObjectListItem;
  readonly columns?: readonly string[];
  readonly limit?: number;
  readonly peek?: OperationSectionSource;
  readonly timeline?: LifecycleTimelineSetting | boolean;
  readonly clamp?: {
    readonly chars?: number;
    readonly lines?: number;
    readonly more?: string;
  };
  readonly collapsed?: string;
  readonly description?: string;
  readonly width?: number;
  readonly actions?: readonly string[];
  readonly links?: readonly CellLink[];
  readonly header?: false;
  readonly icon?: ResourceIconName;
  readonly opens?: string;
  readonly pinnedFilter?: boolean;
  readonly filterBounds?: FilterBounds;
}
type CellLink = Pick<NonNullable<ResourceDef["links"]>[number], "label" | "href" | "to" | "when">;
interface FilterBounds {
  readonly gte: string;
  readonly lte: string;
}
type FieldSettings = Readonly<Record<string, Readonly<Record<string, FieldDisplay>>>>;
export declare function defineKind<V>(kind: KindDefinition<V>): FieldKind;
declare const NAV_GROUP_NAMES: readonly ["work", "team", "billing", "sales", "catalog", "developers", "fleet", "logistics", "monitoring", "settings", "records", "system"];
type NavGroupName = (typeof NAV_GROUP_NAMES)[number];
type NavigationTarget = string | {
  readonly resource: string;
  readonly label?: string;
  readonly title?: string;
  readonly views?: boolean;
} | {
  readonly path: `/${string}`;
  readonly label?: string;
  readonly title?: string;
};
interface NavigationHub {
  readonly label: string;
  readonly icon?: ReactNode;
  readonly items: readonly NavigationTarget[];
  readonly views?: boolean;
  readonly describe?: (count: number) => string;
}
type NavigationItem = NavigationTarget | NavigationHub;
interface NavigationGroup {
  readonly label: string;
  readonly items: readonly NavigationItem[];
  readonly roles?: readonly string[];
}
type NavBadgeCount = string | readonly string[] | ((data: unknown) => number | undefined);
interface NavBadgeSource {
  readonly operation: string;
  readonly query?: Readonly<Record<string, unknown>>;
  readonly interval?: number | false;
  readonly counts: Readonly<Record<string, NavBadgeCount>>;
  readonly describe?: Readonly<Record<string, (count: number) => string>>;
}
declare const ENTITY_HUES: readonly ["red", "orange", "amber", "green", "teal", "blue", "violet", "pink"];
type EntityHue = (typeof ENTITY_HUES)[number];
declare const NEUTRAL_HUE = "neutral";
type StatusHue = EntityHue | typeof NEUTRAL_HUE;
type Row$16 = Readonly<Record<string, unknown>>;
interface RecordSlot {
  readonly record: Row$16;
  readonly id: string;
  readonly open: () => void;
  readonly save: (values: Row$16) => Promise<boolean>;
}
interface GalleryCardSlot extends RecordSlot {
  readonly index: number;
  readonly selected: boolean;
  readonly select: (selected: boolean) => void;
  readonly title: string;
  readonly image: string | undefined;
  readonly facts: readonly string[];
  readonly value: (field: string) => ReactNode;
}
interface CardParts {
  readonly image?: string;
  readonly badges?: readonly string[];
  readonly facts?: readonly string[];
}
type CardSettings = CardParts | ((card: GalleryCardSlot) => ReactNode);
declare const STATUS_GLYPHS: readonly ["dashed", "half", "check", "filled", "reverted", "slashed", "boxed", "signal-low", "signal-medium", "signal-high", "alert"];
type StatusGlyphKind = (typeof STATUS_GLYPHS)[number];
type BrandMarkVariant = "default" | "mono";
interface BrandMark {
  readonly icon: ComponentType<{
    readonly variant?: BrandMarkVariant;
    readonly className?: string;
    readonly "aria-hidden"?: boolean;
  }>;
  readonly light?: BrandMarkVariant;
  readonly dark?: BrandMarkVariant;
}
interface CutoffSettings {
  readonly after: number;
  readonly label: string;
  readonly countWhen?: Rule;
}
interface BoardColumnSettings {
  readonly summary?: {
    readonly label: string;
    readonly when: Rule;
    readonly help?: string;
  };
  readonly sort?: readonly {
    readonly field: string;
    readonly dir: "asc" | "desc";
  }[];
  readonly fold?: {
    readonly when: Rule;
    readonly label?: string;
  };
}
interface RecordSectionContext {
  readonly resource: string;
  readonly id: string;
  readonly record: Readonly<Record<string, unknown>>;
}
interface RecordFieldSectionContext extends RecordSectionContext {
  readonly field: string;
  readonly value: unknown;
}
type LinkRoute = NonNullable<Exclude<NonNullable<FieldDef["link"]>, string>["to"]>;
interface CountPlace {
  readonly label: string;
  readonly icon?: ReactNode;
  readonly href?: string;
  readonly to?: LinkRoute;
}
type RelatedCount = CountPlace & ({
  readonly resource: string;
  readonly filters?: Readonly<Record<string, string>>;
  readonly count?: undefined;
} | {
  readonly count: string | ((record: Readonly<Record<string, unknown>>) => number);
  readonly resource?: undefined;
  readonly filters?: undefined;
});
type SectionTone = "attention" | "danger" | "positive";
interface SectionToneRule {
  readonly when: Rule;
  readonly tone: SectionTone;
}
interface SectionPlace {
  readonly id: string;
  readonly title?: string | ((context: RecordSectionContext) => string | false);
  readonly description?: string | ((context: RecordSectionContext) => string | undefined);
  readonly tone?: SectionTone | readonly SectionToneRule[] | ((context: RecordSectionContext) => SectionTone | undefined);
  readonly icon?: ReactNode;
  readonly actions?: ReactNode | ((context: RecordSectionContext) => ReactNode);
  readonly more?: {
    readonly label: string;
    readonly tab: string;
  };
  readonly visibleWhen?: Rule;
  readonly after?: string;
  readonly before?: string;
  readonly column?: "main" | "side";
}
type RecordSectionField = string | {
  readonly label: string;
  readonly fields: readonly string[];
};
type RecordSectionSlot = SectionPlace & ({
  readonly render: (context: RecordSectionContext) => ReactNode;
  readonly counts?: never;
  readonly fields?: never;
} | {
  readonly counts: readonly RelatedCount[];
  readonly render?: never;
  readonly fields?: never;
} | {
  readonly fields: readonly RecordSectionField[];
  readonly labels?: false;
  readonly collapsed?: string;
  readonly render?: never;
  readonly counts?: never;
});
interface RecordTabPreview {
  readonly relation: string;
  readonly limit?: number;
  readonly columns?: readonly string[];
  readonly more?: {
    readonly label: string;
    readonly tab: string;
  };
}
interface RecordTabGroup {
  readonly id: string;
  readonly label: string;
  readonly tabs: readonly {
    readonly id: string;
    readonly label: string;
    readonly items: readonly string[];
  }[];
}
type RecordTabItem = string | RecordTabPreview | RecordTabGroup;
interface RecordTabSetting {
  readonly id: string;
  readonly label: string;
  readonly items?: readonly RecordTabItem[];
  readonly count?: false | string | ((record: Readonly<Record<string, unknown>>) => number | undefined);
}
type RecordHeaderItem = string | {
  readonly field: string;
  readonly when?: Rule;
  readonly prefix?: string;
  readonly as?: "badge";
  readonly tone?: "neutral" | "info" | "positive" | "warning" | "danger";
};
type RecordNumberSetting = {
  readonly label: string;
  readonly field: string;
} | {
  readonly label: string;
  readonly relation: string;
};
interface RecordNotice {
  readonly when: Rule;
  readonly from?: "record" | "created";
  readonly title: string;
  readonly body?: string;
  readonly tone?: MetaTone;
  readonly action?: string;
  readonly actionLabel?: string;
}
type RecordBarAction = string | {
  readonly action: string;
  readonly shortLabel?: string;
  readonly tone?: "danger";
};
interface RecordMenuGroup {
  readonly label?: string;
  readonly items: readonly string[];
}
interface RecordHeaderActions {
  readonly actions?: readonly RecordBarAction[];
  readonly primary?: string;
  readonly menu?: readonly RecordMenuGroup[];
  readonly copyItems?: false;
}
interface RecordActionBar extends RecordHeaderActions {
  readonly status?: string | ((record: Readonly<Record<string, unknown>>) => ReactNode);
  readonly feedback?: "bar";
}
type PageCrumb = {
  readonly label: string;
  readonly to?: string;
} | {
  readonly resource: string;
  readonly id?: Id;
};
interface RecordPeekContentProps {
  readonly resource: string;
  readonly id: string;
  readonly record: Readonly<Record<string, unknown>>;
  readonly position?: number;
  readonly total?: number;
  readonly previous?: () => void;
  readonly next?: () => void;
}
type FaceSite = string | ((record: Readonly<Record<string, unknown>>) => string | undefined);
interface RecordFaceSettings {
  readonly site?: FaceSite;
}
interface RecordSettings {
  readonly shape?: RecordShape;
  readonly face?: RecordFaceSettings;
  readonly peek?: ComponentType<RecordPeekContentProps>;
  readonly title?: string | ((record: Readonly<Record<string, unknown>>) => string | undefined);
  readonly documentTitle?: string | ((record: Readonly<Record<string, unknown>>) => string);
  readonly crumbs?: (record: Readonly<Record<string, unknown>>) => readonly PageCrumb[];
  readonly actionBar?: RecordActionBar;
  readonly headerActions?: RecordHeaderActions;
  readonly notices?: readonly RecordNotice[];
  readonly tabs?: readonly RecordTabSetting[];
  readonly header?: readonly RecordHeaderItem[];
  readonly facts?: readonly string[];
  readonly numbers?: readonly RecordNumberSetting[];
  readonly loading?: {
    readonly columns?: readonly string[];
  };
  readonly errorMessages?: RecordErrorMessages;
  readonly errorVariant?: "page" | "alert";
}
type RecordErrorState = "default" | "network" | "server" | "forbidden" | "notFound" | "conflict" | "unauthorized" | "validation" | "generic";
type RecordErrorMessages = Partial<Record<RecordErrorState, {
  readonly title?: string;
  readonly description?: string;
}>>;
type RecordFieldSectionRender = (context: RecordFieldSectionContext) => ReactNode;
interface RecordSections {
  readonly add?: readonly RecordSectionSlot[];
  readonly reads?: readonly OperationSectionSource[];
  readonly replace?: Readonly<Record<string, RecordFieldSectionRender | {
    readonly render: RecordFieldSectionRender;
    readonly whenEmpty?: boolean;
    readonly tone?: SectionTone | ((context: RecordFieldSectionContext) => SectionTone | undefined);
  }>>;
}
interface ListSectionContext {
  readonly resource: string;
  readonly query: Query;
  readonly setQuery: (query: Query) => void;
}
type RowTone = "accent" | "highlight" | "positive" | "warning" | "danger" | "muted";
interface RowToneRule {
  readonly when: Rule;
  readonly tone: RowTone;
  readonly fill?: boolean;
}
interface ListSettings {
  readonly before?: ReactNode | ((context: ListSectionContext) => ReactNode);
  readonly rowTones?: readonly RowToneRule[];
  readonly open?: Exclude<NonNullable<FieldDef["link"]>, string>;
  readonly metricsLayout?: "tiles" | "line";
  readonly rowDetails?: {
    readonly fields: readonly string[];
  };
  readonly paging?: "pages" | "more";
  readonly pager?: "buttons" | "links";
  readonly end?: string;
}
interface NotFoundSettings {
  readonly action?: {
    readonly label?: string;
    readonly href?: string;
  };
}
interface Tenant {
  readonly resource: string;
  readonly value: () => string;
  readonly current: () => string | undefined;
  readonly select: (id: string) => void;
  readonly subscribe: (listener: () => void) => () => void;
}
interface TenantConfig {
  readonly resource: string;
  readonly key?: string;
}
export declare function createTenant(config: TenantConfig): Tenant;
interface AccountMenuItem {
  readonly label: string;
  readonly icon?: ReactNode;
  readonly href?: string;
  readonly onSelect?: () => void;
}
interface AccountMenuProps {
  readonly compact?: boolean;
  readonly side?: "top" | "bottom" | "right";
  readonly items?: readonly AccountMenuItem[];
  readonly className?: string;
}
export declare function AccountMenu({ compact, side: wanted, items, className }: AccountMenuProps): ReactElement;
interface ThreadPlan {
  readonly parts: readonly FieldDef[];
  readonly body: FieldDef;
  readonly speaker?: FieldDef;
  readonly time?: FieldDef;
  readonly attachments?: FieldDef;
  readonly order?: FieldDef;
}
export declare function messagePlan(parts: readonly FieldDef[]): ThreadPlan | undefined;
type Row$15 = Readonly<Record<string, unknown>>;
interface ThreadProps {
  readonly rows: readonly Row$15[];
  readonly fields?: readonly FieldDef[];
  readonly resource?: string;
  readonly plan?: ThreadPlan;
  readonly align?: ThreadSettings["align"];
  readonly meta?: ThreadSettings["meta"];
  readonly badges?: ThreadSettings["badges"];
  readonly link?: ThreadSettings["link"];
  readonly className?: string;
}
export declare function Thread({ rows, fields, resource, plan, align, meta, badges, link, className }: ThreadProps): ReactElement | null;
type Row$14 = Readonly<Record<string, unknown>>;
interface ObjectListProps {
  readonly items: readonly Row$14[];
  readonly item: ObjectListItem;
  readonly fields?: readonly FieldDef[];
  readonly as?: ObjectListVariant;
  readonly limit?: number;
  readonly label?: string;
  readonly empty?: ReactNode;
  readonly className?: string;
}
export declare function ObjectList({ items, item, fields, as, limit, label, empty, className }: ObjectListProps): ReactElement | null;
type AvatarSize = 16 | 20 | 24 | 28 | 32 | 40 | 48;
type GlyphKind = StatusGlyphKind | "dot";
interface SiteIconProps {
  readonly domain: string;
  readonly fallback?: ReactNode;
}
export declare function SiteIcon({ domain, fallback }: SiteIconProps): ReactNode;
type Row$13 = Readonly<Record<string, unknown>>;
interface EntityMarkProps {
  readonly resource: string;
  readonly record: Row$13;
  readonly size?: AvatarSize;
  readonly className?: string;
}
export declare function EntityMark({ resource, record, size, className }: EntityMarkProps): ReactElement | null;
interface RecordHrefOptions {
  readonly tab?: string;
  readonly action?: string;
  readonly item?: string | number;
  readonly query?: Readonly<Record<string, string | number | boolean>>;
}
type RecordHref = (resource: string, id: Id, options?: RecordHrefOptions) => string;
export declare function useRecordHref(): RecordHref;
export declare function useNavigateTo(): (href: string) => void;
interface FieldValueProps {
  readonly resource: string;
  readonly field: string;
  readonly value: unknown;
  readonly record?: Readonly<Record<string, unknown>>;
  readonly className?: string;
}
export declare function FieldValue({ resource, field: name, value, record, className }: FieldValueProps): ReactElement;
export declare function Crumbs(): ReactElement;
interface AdmigoLayoutProps {
  readonly children: ReactNode;
}
export declare function NavTrigger(): ReactElement;
export declare function SearchButton(): ReactElement;
export declare function ShortcutsButton(): ReactElement;
export declare function HeaderActions(): ReactElement;
interface HeaderToolsProps {
  readonly themeSwitch?: boolean;
}
export declare function HeaderTools({ themeSwitch }: HeaderToolsProps): ReactElement;
interface HeaderProps {
  readonly children?: ReactNode;
  readonly className?: string;
  readonly themeSwitch?: boolean;
}
export declare function Header({ children, className, themeSwitch }: HeaderProps): ReactElement;
interface IconRailProps {
  readonly captions?: boolean;
  readonly header?: ReactNode;
  readonly children?: ReactNode;
  readonly footer?: ReactNode;
  readonly className?: string;
}
export declare function IconRail({ captions, header, children, footer, className }: IconRailProps): ReactElement;
interface SectionPanelProps {
  readonly children?: ReactNode;
  readonly className?: string;
}
export declare function SectionPanel({ children, className }: SectionPanelProps): ReactElement;
interface ShellControls {
  readonly openSearch: () => void;
  readonly openShortcuts: () => void;
  readonly openAbout: () => void;
  readonly collapsed: boolean;
  readonly setCollapsed: (collapsed: boolean) => void;
  readonly section: string | undefined;
  readonly setSection: (section: string | undefined) => void;
}
export declare function useShell(): ShellControls;
type NavigationLeafEntry = {
  readonly kind: "resource";
  readonly name: string;
  readonly label: string;
} | {
  readonly kind: "page";
  readonly path: string;
  readonly label: string;
};
interface NavigationSection {
  readonly id: string;
  readonly label: string;
  readonly resources: readonly {
    readonly name: string;
    readonly label: string;
  }[];
  readonly pages: readonly {
    readonly path: string;
    readonly label: string;
  }[];
  readonly entries: readonly (NavigationLeafEntry | {
    readonly kind: "hub";
    readonly label: string;
    readonly entries: readonly NavigationLeafEntry[];
  })[];
}
export declare function useNavigation(): readonly NavigationSection[];
interface ThemeControls {
  readonly scheme: "light" | "dark" | "system";
  readonly resolved: "light" | "dark";
  readonly switchable: boolean;
  readonly setScheme: (scheme: "light" | "dark" | "system") => void;
}
export declare function useTheme(): ThemeControls;
interface WorkspaceControls {
  readonly name: string;
  readonly currentId: string | undefined;
  readonly workspaces: readonly {
    readonly id: string;
    readonly name: string;
  }[];
  readonly select: ((id: string) => void) | undefined;
}
export declare function useWorkspace(): WorkspaceControls;
interface NavigationLink {
  readonly label: string;
  readonly href: string;
  readonly icon?: ReactNode;
  readonly badge?: ReactNode;
}
interface NavigationProps {
  readonly section?: string;
  readonly compact?: boolean;
  readonly links?: readonly NavigationLink[];
  readonly className?: string;
}
export declare function Navigation({ section, compact, links, className }: NavigationProps): ReactElement;
interface ShellProps {
  readonly children: ReactNode;
  readonly className?: string;
  readonly collapsed?: boolean;
  readonly defaultCollapsed?: boolean;
  readonly onCollapsedChange?: (collapsed: boolean) => void;
}
export declare function Shell({ children, className, collapsed, defaultCollapsed, onCollapsedChange }: ShellProps): ReactElement;
interface MainProps {
  readonly children: ReactNode;
  readonly className?: string;
}
export declare function Main({ children, className }: MainProps): ReactElement;
interface WorkspaceSwitcherProps {
  readonly compact?: boolean;
}
export declare function WorkspaceSwitcher({ compact }: WorkspaceSwitcherProps): ReactElement;
interface AdmigoBadgeProps {
  readonly compact?: boolean;
  readonly caption?: boolean;
  readonly side?: "right" | "bottom";
}
export declare function AdmigoBadge({ compact, caption, side }: AdmigoBadgeProps): ReactElement | null;
interface SidebarProps {
  readonly header?: ReactNode;
  readonly children?: ReactNode;
  readonly footer?: ReactNode;
  readonly className?: string;
}
export declare function Sidebar({ className, ...slots }: SidebarProps): ReactElement;
export declare function NavMenus(): ReactElement;
interface TopBarProps {
  readonly start?: ReactNode;
  readonly children?: ReactNode;
  readonly end?: ReactNode;
  readonly className?: string;
}
export declare function TopBar({ start, children, end, className }: TopBarProps): ReactElement;
export declare function usePageTitle(title: string | undefined): void;
export declare function usePageCrumbs(crumbs: readonly PageCrumb[]): void;
type HistoryMode = "browser" | "hash" | "memory" | {
  readonly memory: string;
};
interface AdmigoStatusStyle {
  readonly glyph: StatusGlyphKind;
  readonly hue: StatusHue;
}
interface AdmigoPage {
  readonly path: `/${string}`;
  readonly element: ReactNode;
  readonly label?: string;
  readonly icon?: ReactNode;
  readonly roles?: readonly string[];
}
interface AdmigoAppProps {
  readonly admin: Admin;
  readonly pages?: readonly AdmigoPage[];
  readonly basePath?: string;
  readonly history?: HistoryMode;
  readonly redirects?: Readonly<Record<`/${string}`, `/${string}`>>;
  readonly embedded?: boolean;
  readonly brand?: {
    readonly name: string;
    readonly logoUrl?: string;
    readonly caption?: string;
    readonly href?: string;
  };
  readonly notFound?: NotFoundSettings;
  readonly colorScheme?: "switch" | "light" | "dark" | "system";
  readonly layout?: ComponentType<AdmigoLayoutProps>;
  readonly display?: {
    readonly statuses?: Readonly<Record<string, Readonly<Record<string, AdmigoStatusStyle>>>>;
    readonly marks?: Readonly<Record<string, Readonly<Record<string, BrandMark>>>>;
    readonly avatars?: {
      readonly fallback?: "initials" | "illustration" | "icon";
    };
    readonly attention?: Readonly<Record<string, string>>;
    readonly board?: Readonly<Record<string, string | {
      readonly field?: string;
      readonly columns?: BoardColumnSettings;
    }>>;
    readonly remember?: boolean | Readonly<Record<string, boolean>>;
    readonly cutoff?: Readonly<Record<string, CutoffSettings>>;
    readonly tabs?: Readonly<Record<string, readonly string[]>>;
    readonly rows?: Readonly<Record<string, {
      readonly children: string;
      readonly resource?: string;
    }>>;
    readonly views?: Readonly<Record<string, ListArchetype>>;
    readonly scopes?: Readonly<Record<string, ScopeSetting>>;
    readonly slugs?: Readonly<Record<string, string>>;
    readonly records?: Readonly<Record<string, RecordShape | RecordSettings>>;
    readonly icons?: Readonly<Record<string, ResourceIconName | ReactElement>>;
    readonly navigation?: readonly NavigationGroup[];
    readonly unlisted?: readonly string[];
    readonly badges?: readonly NavBadgeSource[];
    readonly ranges?: Readonly<Record<string, readonly (readonly [string, string])[]>>;
    readonly fields?: FieldSettings;
    readonly favicons?: FaviconProvider | false;
    readonly documents?: DocumentSettings;
    readonly sections?: Readonly<Record<string, RecordSections>>;
    readonly lists?: Readonly<Record<string, ListSettings>>;
    readonly cards?: Readonly<Record<string, CardSettings>>;
    readonly forms?: Readonly<Record<string, FormSettings>>;
    readonly picks?: PickSettings;
    readonly polarity?: Readonly<Record<string, MetricPolarity>>;
    readonly metrics?: MetricsSettings;
    readonly banners?: BannerSettings;
    readonly threads?: ThreadsSettings;
  };
  readonly kinds?: readonly FieldKind[];
  readonly branding?: {
    readonly attribution?: boolean;
  };
  readonly document?: {
    readonly separator?: string;
    readonly suffix?: boolean;
    readonly favicon?: string;
    readonly template?: string;
    readonly rootCrumb?: boolean;
    readonly crumbCount?: boolean;
  };
  readonly i18n?: I18nConfig;
  readonly format?: FormatSetting;
  readonly dashboard?: DashboardSettings | false;
  readonly home?: ComponentType | {
    readonly component?: ComponentType;
    readonly label?: string;
    readonly icon?: ReactNode;
  };
  readonly auth?: AuthMechanism;
  readonly signIn?: ComponentType;
  readonly tenant?: Tenant;
  readonly translations?: {
    readonly machine?: (request: {
      readonly text: string;
      readonly from: string;
      readonly to: string;
      readonly field: string;
      readonly resource?: string;
      readonly signal: AbortSignal;
    }) => Promise<string>;
  };
}
export declare function AdmigoApp(props: AdmigoAppProps): ReactElement;
type SignInFailure = "invalid" | "invalidUsername" | "invalidKey" | "locked" | "throttled" | "network" | "popup" | "unknown";
interface SignInHeadingProps {
  readonly id?: string;
  readonly title?: string;
  readonly description?: string;
  readonly align?: "center" | "start";
  readonly className?: string;
}
interface SignInProviderButtonProps {
  readonly provider?: string;
  readonly label: string;
  readonly mark: ReactNode;
  readonly pending: boolean;
  readonly disabled: boolean;
  readonly onClick: () => void;
}
interface SignInSlots {
  readonly fields?: ReactNode;
  readonly renderProvider?: (button: SignInProviderButtonProps) => ReactNode;
}
interface SignInPanelProps extends SignInSlots {
  readonly flow?: "form" | "picker";
  readonly align?: "center" | "start";
  readonly title?: string;
  readonly description?: string;
  readonly className?: string;
  readonly heading?: boolean;
}
export declare function SignInHeading(props: SignInHeadingProps): ReactElement;
export declare function SignInPanel({ flow, align, title, description, className, fields, renderProvider, heading: headed }: SignInPanelProps): ReactElement;
interface SignInMethodsProps {
  readonly className?: string;
}
interface MethodsProps extends SignInMethodsProps {
  readonly returnTo?: string;
  readonly dialog?: {
    readonly identifier?: string;
    readonly actions: ReactNode;
  };
}
export declare function SignInMethods({ returnTo: given, dialog, className }: MethodsProps): ReactNode;
type RedirectOption = Extract<SignInOption, {
  kind: "redirect";
}>;
interface SignInPasswordValues {
  readonly identifier: string;
  readonly password: string;
  readonly remember?: boolean;
  readonly extra?: Readonly<Record<string, string>>;
}
interface SignInState {
  readonly options: readonly SignInOption[];
  readonly providers: readonly RedirectOption[];
  readonly pending: SignInOption | undefined;
  readonly failure: SignInFailure | undefined;
  readonly message: string | undefined;
  readonly password: (values: SignInPasswordValues) => Promise<void>;
  readonly apiKey: (key: string, remember?: boolean) => Promise<void>;
  readonly redirect: (option?: RedirectOption) => Promise<void>;
  readonly reset: () => void;
}
export declare function useSignIn(): SignInState;
interface SignInImage {
  readonly src: string;
  readonly dark?: string;
  readonly alt?: string;
}
type SignInLockup = "stacked" | "inline";
interface SignInScreenOptions extends Pick<SignInPanelProps, "title" | "description" | "fields" | "renderProvider"> {
  readonly className?: string;
  readonly header?: ReactNode;
  readonly footer?: ReactNode;
  readonly lockup?: SignInLockup;
}
type SignInScreenProps = SignInScreenOptions & ({
  readonly layout?: "centered" | "picker" | "bare";
} | {
  readonly layout: "split";
  readonly tagline?: string;
  readonly image?: SignInImage;
  readonly panel?: ReactNode;
} | {
  readonly layout: "backdrop";
  readonly image?: SignInImage;
  readonly background?: ReactNode;
});
export declare function SignInScreen(props: SignInScreenProps): ReactElement;
interface ProviderMarkProps {
  readonly provider?: string;
}
declare function ProviderMark({ provider }: ProviderMarkProps): ReactElement;
export declare function ThemeSwitch(): ReactElement | null;
export declare function useRouteParams(): Readonly<Record<string, string>>;
export declare function useSearchState(name: string): readonly [string | undefined, (value: string | undefined) => void];
interface EndpointInput {
  readonly path?: Readonly<Record<string, string | number>>;
  readonly query?: Readonly<Record<string, unknown>>;
  readonly body?: unknown;
}
interface EndpointPaging {
  readonly param?: string;
  readonly perPage?: number;
  readonly perPageParam?: string;
  readonly lastPage?: string;
  readonly total?: string;
}
interface EndpointPage {
  readonly page: number;
  readonly pageCount?: number;
  readonly total?: number;
  readonly pageSize?: number;
  readonly onPageChange: (page: number) => void;
}
interface EndpointOptions<T> extends EndpointInput {
  readonly enabled?: boolean;
  readonly paged?: EndpointPaging;
  readonly initial?: unknown;
  readonly refetchInterval?: number | false | ((data: NoInfer<T> | undefined) => number | false);
  readonly select?: (raw: unknown) => T;
}
interface EndpointState<T> {
  readonly data: T | undefined;
  readonly status: "loading" | "error" | "ready";
  readonly error: Error | undefined;
  readonly stale: boolean;
  readonly fetching: boolean;
  readonly updatedAt: number | undefined;
  readonly refetch: () => void;
  readonly paging?: EndpointPage;
}
export declare function useEndpoint<T>(operationId: string, options: EndpointOptions<T> & {
  readonly select: (raw: unknown) => T;
}): EndpointState<T>;
export declare function useEndpoint(operationId: string, options?: Omit<EndpointOptions<unknown>, "select">): EndpointState<unknown>;
type Row$12 = Readonly<Record<string, unknown>>;
interface ResourceFormProps {
  readonly resource: string;
  readonly id?: Id;
  readonly record?: Row$12;
  readonly values?: Row$12;
  readonly only?: readonly string[];
  readonly layout?: "stack" | "row" | "cells";
  readonly submitLabel?: string;
  readonly actions?: ReactNode;
  readonly label?: string;
  readonly showLabels?: boolean;
  readonly onSaved?: (record: Row$12) => void;
  readonly navigate?: string | ((record: Row$12) => string | undefined);
  readonly onCancel?: () => void;
  readonly className?: string;
}
export declare function ResourceForm({ resource: name, id, record, ...rest }: ResourceFormProps): ReactElement;
type DeltaMode = "percent" | "points" | "absolute";
type DeltaFromZero = "new" | "absolute" | "hide";
declare const WIDTHS: {
  readonly sm: "sm:max-w-sm";
  readonly md: "sm:max-w-lg";
  readonly lg: "sm:max-w-3xl";
};
interface DialogProps {
  readonly title: string;
  readonly description?: string;
  readonly children?: ReactNode;
  readonly footer?: ReactNode;
  readonly trigger?: ReactElement | string;
  readonly disabled?: boolean;
  readonly disabledReason?: string;
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly size?: keyof typeof WIDTHS;
  readonly className?: string;
}
export declare function Dialog({ title, description, children, footer, trigger, disabled, disabledReason, open, onOpenChange, size, className }: DialogProps): ReactElement;
interface DisclosureProps {
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly actions?: ReactNode;
  readonly children: ReactNode;
  readonly open?: boolean;
  readonly defaultOpen?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly remember?: string;
  readonly className?: string;
}
export declare function Disclosure({ title, description, actions, children, open, defaultOpen, onOpenChange, remember, className }: DisclosureProps): ReactElement;
type MarkdownImages = ImagePolicy;
interface MarkdownProps {
  readonly children: string;
  readonly html?: boolean;
  readonly citations?: boolean;
  readonly images?: MarkdownImages;
  readonly className?: string;
}
export declare function Markdown({ children, html, citations, images, className }: MarkdownProps): ReactElement;
interface SegmentedOption {
  readonly value: string;
  readonly label: string;
  readonly title?: string;
}
interface SegmentedControlProps {
  readonly label: string;
  readonly options: readonly SegmentedOption[];
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onValueChange?: (value: string) => void;
  readonly className?: string;
}
export declare function SegmentedControl({ label, options, value, defaultValue, onValueChange, className }: SegmentedControlProps): ReactElement;
interface TabItem {
  readonly value: string;
  readonly label: string;
  readonly count?: number;
  readonly href?: string;
  readonly disabled?: boolean;
}
interface TabsProps {
  readonly label: string;
  readonly items: readonly TabItem[];
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onValueChange?: (value: string) => void;
  readonly children?: (value: string) => ReactNode;
  readonly className?: string;
}
export declare function Tabs({ label, items, value, defaultValue, onValueChange, children, className }: TabsProps): ReactElement;
type ValueFormat = "number" | "money" | "percent" | "duration" | ((value: number) => string);
declare const VARIANTS: {
  readonly primary: "default";
  readonly secondary: "outline";
  readonly ghost: "ghost";
  readonly danger: "destructive";
  readonly link: "link";
};
interface ButtonProps {
  readonly children: ReactNode;
  readonly variant?: keyof typeof VARIANTS;
  readonly size?: "sm" | "md";
  readonly icon?: ReactNode;
  readonly href?: string;
  readonly download?: string | boolean;
  readonly target?: "_blank" | "_self";
  readonly type?: "button" | "submit";
  readonly disabled?: boolean;
  readonly pending?: boolean;
  readonly onClick?: MouseEventHandler<HTMLElement>;
  readonly className?: string;
}
export declare function Button({ children, variant, size, icon, href, download, target, type, disabled, pending, onClick, className }: ButtonProps): ReactElement;
declare const TONES$2: {
  readonly info: {
    readonly variant: "info";
    readonly icon: [string, {
      [key: string]: string | number;
    }][] | readonly (readonly [string, {
      readonly [key: string]: string | number;
    }])[];
  };
  readonly positive: {
    readonly variant: "success";
    readonly icon: [string, {
      [key: string]: string | number;
    }][] | readonly (readonly [string, {
      readonly [key: string]: string | number;
    }])[];
  };
  readonly warning: {
    readonly variant: "warning";
    readonly icon: [string, {
      [key: string]: string | number;
    }][] | readonly (readonly [string, {
      readonly [key: string]: string | number;
    }])[];
  };
  readonly danger: {
    readonly variant: "destructive";
    readonly icon: [string, {
      [key: string]: string | number;
    }][] | readonly (readonly [string, {
      readonly [key: string]: string | number;
    }])[];
  };
};
type CalloutTone = keyof typeof TONES$2;
interface CalloutProps {
  readonly title: ReactNode;
  readonly tone?: CalloutTone;
  readonly children?: ReactNode;
  readonly action?: ReactNode;
  readonly icon?: ReactNode;
  readonly className?: string;
}
export declare function Callout({ title, tone, children, action, icon, className }: CalloutProps): ReactElement;
interface CopyButtonProps {
  readonly value: string;
  readonly label?: string;
  readonly className?: string;
}
export declare function CopyButton({ value, label, className }: CopyButtonProps): ReactElement;
interface FactItem {
  readonly label: string;
  readonly value: ReactNode;
  readonly hint?: ReactNode;
  readonly aside?: ReactNode;
}
interface FactsProps {
  readonly items?: readonly FactItem[];
  readonly value?: Readonly<Record<string, unknown>> | null;
  readonly label?: string;
  readonly title?: string;
  readonly layout?: "rows" | "stacked";
  readonly className?: string;
}
export declare function Facts({ items, value, label, title, layout, className }: FactsProps): ReactElement;
interface FormRowProps {
  readonly children: ReactNode;
  readonly label?: string;
  readonly className?: string;
}
export declare function FormRow({ children, label, className }: FormRowProps): ReactElement;
interface HintProps {
  readonly content: ReactNode;
  readonly children: ReactElement;
  readonly side?: "top" | "bottom" | "left" | "right";
}
export declare function Hint({ content, children, side }: HintProps): ReactElement;
interface JsonViewerProps {
  readonly value: unknown;
  readonly label: string;
  readonly className?: string;
}
export declare function JsonViewer({ value, label, className }: JsonViewerProps): ReactElement;
declare const TONES$1: {
  readonly neutral: {
    readonly hue: "neutral";
    readonly glyph: "dot";
  };
  readonly info: {
    readonly hue: "blue";
    readonly glyph: "half";
  };
  readonly positive: {
    readonly hue: "green";
    readonly glyph: "check";
  };
  readonly warning: {
    readonly hue: "amber";
    readonly glyph: "alert";
  };
  readonly danger: {
    readonly hue: "red";
    readonly glyph: "alert";
  };
};
type StatusTone = keyof typeof TONES$1;
interface StatusProps {
  readonly label: string;
  readonly tone?: StatusTone;
  readonly glyph?: GlyphKind;
  readonly variant?: "tag" | "text" | "note";
  readonly icon?: ReactNode;
  readonly className?: string;
}
export declare function Status({ label, tone, glyph, variant, icon, className }: StatusProps): ReactElement;
interface PreformattedProps {
  readonly children: string;
  readonly label: string;
  readonly maxHeight?: number;
  readonly font?: "mono" | "sans";
  readonly className?: string;
}
export declare function Preformatted({ children, label, maxHeight, font, className }: PreformattedProps): ReactElement;
type Columns = number | string;
declare const GAPS: {
  readonly none: "gap-0";
  readonly xs: "gap-1";
  readonly sm: "gap-2";
  readonly md: "gap-3";
  readonly lg: "gap-4";
};
declare const ALIGN: {
  readonly start: "items-start";
  readonly center: "items-center";
  readonly end: "items-end";
  readonly baseline: "items-baseline";
  readonly stretch: "items-stretch";
};
declare const JUSTIFY: {
  readonly start: "justify-start";
  readonly between: "justify-between";
  readonly end: "justify-end";
};
interface StackProps {
  readonly children: ReactNode;
  readonly direction?: "column" | "row";
  readonly columns?: Columns;
  readonly gap?: keyof typeof GAPS;
  readonly align?: keyof typeof ALIGN;
  readonly justify?: keyof typeof JUSTIFY;
  readonly wrap?: boolean;
  readonly as?: "div" | "section" | "ul" | "ol";
  readonly label?: string;
  readonly className?: string;
}
export declare function Stack({ children, direction, columns, gap, align, justify, wrap, as: Element, label, className }: StackProps): ReactElement;
declare const TONES: {
  readonly default: "text-text";
  readonly strong: "text-text-strong";
  readonly muted: "text-text-secondary";
  readonly subtle: "text-text-tertiary";
  readonly info: "text-info-foreground";
  readonly positive: "text-success-foreground";
  readonly warning: "text-warning-foreground";
  readonly danger: "text-destructive-foreground";
};
declare const SIZES: {
  readonly xs: "text-xs";
  readonly sm: "text-sm";
  readonly md: "text-base";
};
declare const WEIGHTS: {
  readonly regular: "font-normal";
  readonly medium: "font-medium";
  readonly strong: "font-semibold";
};
type TextTone = keyof typeof TONES;
interface TextProps {
  readonly children: ReactNode;
  readonly tone?: TextTone;
  readonly size?: keyof typeof SIZES;
  readonly weight?: keyof typeof WEIGHTS;
  readonly mono?: boolean;
  readonly clamp?: number;
  readonly preWrap?: boolean;
  readonly as?: "p" | "span" | "div";
  readonly className?: string;
}
export declare function Text({ children, tone, size, weight, mono, clamp, preWrap, as: Element, className }: TextProps): ReactElement;
interface ItemListItem {
  readonly id?: string | number;
  readonly title: ReactNode;
  readonly href?: string;
  readonly media?: ReactNode;
  readonly meta?: ReactNode;
  readonly description?: ReactNode;
  readonly quote?: ReactNode;
  readonly status?: ReactNode;
  readonly actions?: ReactNode;
  readonly children?: ReactNode;
  readonly details?: ReactNode;
  readonly tone?: RowTone;
}
interface ItemListProps {
  readonly items: readonly ItemListItem[] | undefined;
  readonly label: string;
  readonly empty?: ReactNode;
  readonly metaPlacement?: "above" | "below";
  readonly detailsLabel?: string;
  readonly className?: string;
}
export declare function ItemList({ items, label, empty, metaPlacement, detailsLabel, className }: ItemListProps): ReactElement;
interface KbdProps {
  readonly children: ReactNode;
  readonly className?: string;
}
export declare function Kbd({ children, className }: KbdProps): ReactElement;
interface ChecklistOption {
  readonly value: string;
  readonly label: string;
  readonly description?: string;
  readonly requires?: readonly string[];
}
interface FieldChecklistProps {
  readonly label: string;
  readonly options: readonly ChecklistOption[];
  readonly value: readonly string[];
  readonly onChange: (value: readonly string[]) => void;
  readonly id?: string;
  readonly included?: string;
  readonly empty?: string;
  readonly invalid?: boolean;
  readonly describedBy?: string;
  readonly onBlur?: () => void;
  readonly className?: string;
}
export declare function FieldChecklist({ label, options, value, onChange, id, included, empty, invalid, describedBy, onBlur, className }: FieldChecklistProps): ReactElement;
interface SelectListItem {
  readonly value: string;
  readonly label: string;
  readonly sublabel?: string;
  readonly media?: ReactNode;
  readonly marker?: {
    readonly tone: "attention" | "positive" | "negative";
    readonly label: string;
  };
}
interface SelectListProps {
  readonly items: readonly SelectListItem[];
  readonly value: string | undefined;
  readonly onValueChange: (value: string) => void;
  readonly label: string;
  readonly orientation?: "vertical" | "horizontal";
  readonly selectOnFocus?: boolean;
  readonly className?: string;
}
export declare function SelectList({ items, value, onValueChange, label, orientation, selectOnFocus, className }: SelectListProps): ReactElement;
type PanelTone = "attention" | "danger" | "positive";
interface ChangedGuard {
  readonly changed: boolean;
  readonly accept: () => void;
}
export declare function useChangedSince(identity: string, dirty: boolean): ChangedGuard;
interface ChangedNoticeProps {
  readonly guard: ChangedGuard;
  readonly title?: string;
  readonly children?: ReactNode;
  readonly actionLabel?: string;
  readonly onAccept?: () => void;
  readonly className?: string;
}
export declare function ChangedNotice({ guard, title, children, actionLabel, onAccept, className }: ChangedNoticeProps): ReactElement | null;
interface ActionInput {
  readonly path?: Readonly<Record<string, string | number>>;
  readonly query?: Readonly<Record<string, unknown>>;
  readonly body?: Readonly<Record<string, unknown>>;
}
interface ActionConfirm {
  readonly title?: string;
  readonly body?: string;
  readonly confirmLabel?: string;
  readonly pendingLabel?: string;
  readonly typeToConfirm?: string;
  readonly tone?: "default" | "destructive";
  readonly closeOnError?: boolean;
  readonly facts?: readonly FactItem[];
  readonly factsLayout?: "rows" | "stacked";
}
interface ActionFinished {
  readonly ok: boolean;
  readonly answer: unknown;
  readonly message?: string;
  readonly error?: AdminError;
}
interface ActionFeedback$1 {
  readonly ok: boolean;
  readonly message: string;
  readonly reload?: {
    readonly label: string;
    readonly run: () => void;
  };
}
interface ActionOptions {
  readonly confirm?: string | ActionConfirm | false;
  readonly success?: string | false | ((result: unknown) => string | false);
  readonly navigate?: string | ((result: unknown) => string | undefined);
  readonly onFinished?: (finished: ActionFinished) => void;
  readonly feedback?: "toast" | "inline";
  readonly onReload?: () => void;
  readonly result?: ActionDef["result"] | false;
}
interface ActionState {
  readonly run: (input?: ActionInput) => Promise<unknown>;
  readonly pending: boolean;
  readonly error: Error | undefined;
  readonly feedback: ActionFeedback$1 | undefined;
}
export declare function useAction(operationId: string, options?: ActionOptions): ActionState;
interface ActionButtonProps extends ActionOptions {
  readonly operation: string;
  readonly input?: ActionInput;
  readonly label?: string;
  readonly pendingLabel?: string;
  readonly pendingText?: string;
  readonly validate?: () => string | undefined;
  readonly validateForm?: boolean;
  readonly validateAs?: "text" | "callout";
  readonly disabled?: boolean;
  readonly disabledReason?: string;
  readonly icon?: ReactNode;
  readonly variant?: "default" | "outline" | "secondary" | "ghost" | "destructive";
  readonly size?: "default" | "sm";
  readonly className?: string;
  readonly open?: {
    readonly path?: string;
    readonly label: string;
  };
  readonly feedbackTarget?: RefObject<HTMLElement | null>;
}
export declare function ActionButton({ operation: operationId, input, label, pendingLabel, pendingText, validate, validateForm, validateAs, disabled, disabledReason, icon, variant, size, className, open, feedbackTarget, ...options }: ActionButtonProps): ReactElement;
interface ActionFeedbackProps {
  readonly feedback: ActionFeedback$1 | undefined;
  readonly className?: string;
}
export declare function ActionFeedback({ feedback, className }: ActionFeedbackProps): ReactElement | null;
type Row$11 = Readonly<Record<string, unknown>>;
interface OperationFormProps extends Omit<ActionOptions, "confirm"> {
  readonly operation: string;
  readonly input?: Omit<ActionInput, "body">;
  readonly values?: Row$11;
  readonly record?: Row$11;
  readonly only?: readonly string[];
  readonly layout?: "stack" | "row";
  readonly label?: string;
  readonly submitLabel?: string;
  readonly pendingLabel?: string;
  readonly submitWhen?: OperationDef["submitWhen"];
  readonly dirtyHint?: string;
  readonly actions?: ReactNode;
  readonly onDone?: (answer: unknown) => void;
  readonly onCancel?: () => void;
  readonly onDirtyChange?: (dirty: boolean) => void;
  readonly className?: string;
}
export declare function OperationForm({ operation: operationId, input, values, record, only, layout, label, submitLabel, pendingLabel, submitWhen, dirtyHint, actions, onDone, onCancel, onDirtyChange, className, ...options }: OperationFormProps): ReactElement;
type Values = Readonly<Record<string, unknown>>;
interface EndpointFiltersProps {
  readonly operation: string;
  readonly value: Values;
  readonly onValueChange: (value: Values) => void;
  readonly only?: readonly string[];
  readonly label?: string;
  readonly className?: string;
}
export declare function EndpointFilters({ operation, value, onValueChange, only, label, className }: EndpointFiltersProps): ReactElement;
type FieldShape = Pick<FieldDef, "type"> & Partial<Omit<FieldDef, "type">>;
interface FormFieldProps {
  readonly name: string;
  readonly field?: string | FieldShape;
  readonly resource?: string;
  readonly operation?: string;
  readonly label?: string;
  readonly filters?: Query["filters"];
  readonly compact?: boolean;
  readonly labelHidden?: boolean;
  readonly optionalMark?: boolean;
  readonly icon?: boolean;
  readonly className?: string;
}
export declare function FormField({ name, field: given, resource, operation, label: shownLabel, filters, compact, labelHidden, optionalMark, icon, className }: FormFieldProps): ReactElement;
interface RecordPeekControls {
  readonly open: (resource: string, id: Id) => void;
  readonly close: () => void;
}
export declare function useRecordPeek(): RecordPeekControls;
type EmptyStateTone = "neutral" | "success" | "warning";
type EmptyStateVariant = "plain" | "card";
interface EmptyStateProps {
  readonly title: string;
  readonly description?: string;
  readonly icon?: ReactNode;
  readonly tone?: EmptyStateTone;
  readonly action?: ReactNode;
  readonly variant?: EmptyStateVariant;
  readonly className?: string;
}
export declare function EmptyState({ title, description, icon, tone, action, variant, className }: EmptyStateProps): ReactElement;
type PageState = "network" | "server" | "forbidden" | "notFound" | "conflict" | "unauthorized" | "generic";
type State = PageState | "validation";
interface StateCopy {
  readonly title?: string;
  readonly description?: string;
}
interface ErrorStateProps {
  readonly error: unknown;
  readonly onRetry?: () => void;
  readonly level?: 1 | 2 | 3 | 4 | 5 | 6;
  readonly variant?: "page" | "alert";
  readonly messages?: Partial<Record<State | "default", StateCopy>>;
  readonly className?: string;
}
export declare function ErrorState({ error, onRetry, level, variant, messages, className }: ErrorStateProps): ReactElement;
type MeterTone = "neutral" | "positive" | "negative" | "warning";
interface ProgressProps {
  readonly value: number;
  readonly max: number;
  readonly label: string;
  readonly tone?: MeterTone | undefined;
  readonly showLabel?: boolean;
  readonly text?: string | undefined;
  readonly layout?: "inline" | "stacked";
  readonly className?: string;
}
export declare function Progress({ value, max, label, tone, showLabel, text, layout, className }: ProgressProps): ReactElement;
interface SignedImageProps {
  readonly operation: string;
  readonly input?: EndpointInput;
  readonly path?: string;
  readonly alt: string;
  readonly width: number;
  readonly height: number;
  readonly onLoad?: () => void;
  readonly className?: string;
}
export declare function SignedImage({ operation, input, path, alt, width, height, onLoad, className }: SignedImageProps): ReactElement;
type Row$10 = Readonly<Record<string, unknown>>;
interface AutoRefresh {
  readonly refresh: () => Promise<void>;
  readonly updatedAt: Date;
  readonly every: number | undefined;
  readonly refreshing: boolean;
}
export declare function useAutoRefresh(name: string, rows?: readonly Row$10[]): AutoRefresh;
type Row$9 = Readonly<Record<string, unknown>>;
interface RefreshCommon {
  readonly showUpdated?: boolean;
  readonly className?: string;
}
type RefreshButtonProps = RefreshCommon & ({
  readonly resource: string;
  readonly rows?: readonly Row$9[];
  readonly endpoint?: never;
  readonly every?: never;
} | {
  readonly endpoint: EndpointState<unknown> | readonly EndpointState<unknown>[];
  readonly every?: number;
  readonly resource?: never;
  readonly rows?: never;
});
export declare function RefreshButton(props: RefreshButtonProps): ReactElement;
interface RefreshNoticeProps {
  readonly endpoint: EndpointState<unknown> | readonly EndpointState<unknown>[];
  readonly message?: string;
  readonly className?: string;
}
export declare function RefreshNotice({ endpoint, message, className }: RefreshNoticeProps): ReactElement | null;
interface TableViewProps {
  readonly resource: string;
  readonly query?: Query;
  readonly activeId?: string;
  readonly onOpen?: (id: string) => void;
  readonly className?: string;
  readonly empty?: ReactNode;
}
export declare function TableView({ resource: name, query, activeId, onOpen, className, empty }: TableViewProps): ReactElement;
interface RecordLayoutProps {
  readonly resource: string;
  readonly id: string;
  readonly shape?: RecordShape;
  readonly header?: ReactNode;
  readonly actionInput?: Readonly<Record<string, unknown>>;
  readonly actions?: ReactNode;
  readonly actionsPlacement?: "before-links" | "after-links";
  readonly feedback?: {
    readonly target: RefObject<HTMLElement | null>;
    readonly actions?: readonly string[];
  };
}
export declare function RecordLayout({ resource: name, id, shape, header, actionInput, actions, actionsPlacement, feedback }: RecordLayoutProps): ReactElement | null;
type Row$8 = Readonly<Record<string, unknown>>;
interface ResourceViewProps {
  readonly resource: string;
  readonly query?: Query;
  readonly activeId?: string;
  readonly onOpen?: (id: string) => void;
  readonly className?: string;
  readonly empty?: ReactNode;
}
interface ChartViewProps extends ResourceViewProps {
  readonly fields?: readonly string[];
}
interface DirectoryViewProps extends ResourceViewProps {
  readonly fields?: readonly string[];
  readonly renderCard?: (card: RecordSlot) => ReactNode;
}
interface FeedItemSlot extends RecordSlot {
  readonly selected: boolean;
  readonly unread: boolean;
}
interface FeedViewProps extends ResourceViewProps {
  readonly renderItem?: (item: FeedItemSlot) => ReactNode;
}
interface GalleryViewProps extends ResourceViewProps {
  readonly fields?: readonly string[];
  readonly renderCard?: (card: GalleryCardSlot) => ReactNode;
  readonly selected?: readonly string[];
  readonly onSelectedChange?: (selected: readonly string[]) => void;
}
type LookupViewProps = ResourceViewProps;
interface MapViewProps extends ResourceViewProps {
  readonly list?: boolean;
  readonly route?: boolean;
}
interface ScheduleViewProps extends ResourceViewProps {
  readonly mode?: "calendar" | "timeline";
  readonly date?: Date;
  readonly onDateChange?: (date: Date) => void;
}
type ScopeValue = string | number | boolean;
interface SettingsViewProps extends ResourceViewProps {
  readonly scope?: ScopeSetting;
  readonly fields?: readonly string[];
  readonly scopeValue?: ScopeValue;
  readonly onScopeChange?: (value: ScopeValue) => void;
  readonly tabs?: boolean;
}
export declare function ChartView(props: ChartViewProps): ReactElement | null;
export declare function DirectoryView(props: DirectoryViewProps): ReactElement | null;
export declare function FeedView(props: FeedViewProps): ReactElement | null;
export declare function GalleryView(props: GalleryViewProps): ReactElement | null;
export declare function LookupView(props: LookupViewProps): ReactElement | null;
export declare function MapView(props: MapViewProps): ReactElement | null;
export declare function ScheduleView(props: ScheduleViewProps): ReactElement | null;
export declare function SettingsView(props: SettingsViewProps): ReactElement | null;
interface ResourceViewState {
  readonly resource: ResourceDef;
  readonly records: readonly Row$8[];
  readonly total: number | undefined;
  readonly loading: boolean;
  readonly error: unknown;
  readonly more: boolean;
  readonly loadMore: () => void;
  readonly retry: () => void;
  readonly idOf: (record: Row$8) => string;
  readonly open: (id: string) => void;
  readonly save: (record: Row$8, values: Row$8) => Promise<boolean>;
  readonly saving: (record: Row$8) => boolean;
}
export declare function useResourceView(props: ResourceViewProps): ResourceViewState;
interface MetricsBandProps {
  readonly resource: string;
  readonly filters?: readonly MetricFilter[];
  readonly search?: string;
  readonly metrics?: readonly BandMetric[] | boolean;
  readonly onFilter?: (filters: readonly MetricFilter[]) => void;
  readonly layout?: "tiles" | "line";
  readonly className?: string;
}
export declare function MetricsBand({ resource: name, filters, search, metrics, onFilter, layout, className }: MetricsBandProps): ReactElement | null;
interface PeriodRangeCopy {
  readonly current: string;
  readonly previous?: string;
  readonly timeZone: string;
}
type PeriodRangeCaption = (range: PeriodRangeCopy) => ReactNode;
interface PeriodRange {
  readonly from: string | null;
  readonly to: string;
  readonly start: string | null;
  readonly end: string;
  readonly days: number | null;
  readonly label: string;
}
interface PeriodState extends PeriodRange {
  readonly preset: PeriodPreset;
  readonly compare: PeriodCompare;
  readonly open: boolean;
  readonly today: string;
  readonly timeZone: string;
  readonly previous?: PeriodRange;
  readonly compareLabel?: string;
}
export declare function usePeriod(): PeriodState;
type DashboardPeriod = PeriodChoice;
interface DashboardProps {
  readonly title?: string;
  readonly description?: ReactNode;
  readonly actions?: ReactNode;
  readonly period?: PeriodPreset;
  readonly presets?: readonly PeriodPreset[];
  readonly compare?: PeriodCompare | readonly PeriodCompare[];
  readonly intervals?: boolean;
  readonly periodControl?: "menu" | "segmented";
  readonly rangeCaption?: PeriodRangeCaption;
  readonly value?: DashboardPeriod;
  readonly onPeriodChange?: (period: DashboardPeriod) => void;
  readonly remember?: boolean;
  readonly polarity?: Readonly<Record<string, MetricPolarity>>;
  readonly error?: unknown;
  readonly onRetry?: () => void;
  readonly className?: string;
  readonly children: ReactNode;
}
interface DashboardRowProps {
  readonly id?: string;
  readonly title?: string;
  readonly description?: ReactNode;
  readonly actions?: ReactNode;
  readonly columns?: Columns;
  readonly period?: boolean;
  readonly tone?: PanelTone;
  readonly children: ReactNode;
}
export declare function Dashboard({ title, description, actions, period, presets, compare, intervals, periodControl, rangeCaption, value, onPeriodChange, remember, polarity, error, onRetry, className, children }: DashboardProps): ReactElement;
export declare function DashboardRow({ id, title, description, actions, columns, period, tone, children }: DashboardRowProps): ReactElement;
interface WidgetChrome {
  readonly className?: string;
  readonly actions?: ReactNode;
  readonly empty?: ReactNode;
}
type CellFormat = "text" | "number" | "money" | "percent" | "share" | "duration" | "date" | "datetime" | "delta" | "link" | "status" | "relative" | "record";
interface CellTones {
  readonly warning?: number;
  readonly danger?: number;
  readonly below?: boolean;
}
type Row$7 = object;
interface CellStatus {
  readonly label?: string;
  readonly tone?: StatusTone;
}
interface DataTableColumn<T extends Row$7 = Readonly<Record<string, unknown>>> {
  readonly key: string;
  readonly label: string;
  readonly format?: CellFormat | ((value: unknown, row: T) => ReactNode);
  readonly currency?: string;
  readonly scale?: MoneyScale;
  readonly exponent?: number;
  readonly previous?: string;
  readonly delta?: DeltaMode;
  readonly polarity?: MetricPolarity;
  readonly metric?: (row: T) => string | undefined;
  readonly href?: (row: T) => string | undefined;
  readonly align?: "start" | "center" | "end";
  readonly total?: boolean | ((rows: readonly T[]) => ReactNode);
  readonly sortable?: boolean;
  readonly onOpen?: (row: T) => void;
  readonly tones?: CellTones;
  readonly secondary?: (row: T) => ReactNode;
  readonly bar?: boolean;
  readonly group?: boolean;
  readonly emptyText?: string;
  readonly relativeStyle?: "strict";
  readonly relativeSuffix?: boolean;
  readonly hideBelow?: "sm" | "md" | "lg";
  readonly formatFor?: (row: T) => CellFormat;
  readonly statuses?: Readonly<Record<string, CellStatus>>;
  readonly resource?: string;
  readonly field?: string;
}
interface DataTableProps<T extends Row$7 = Readonly<Record<string, unknown>>> {
  readonly label: string;
  readonly rows: readonly T[] | undefined;
  readonly columns: readonly DataTableColumn<T>[];
  readonly heading?: boolean;
  readonly columnHeaders?: boolean;
  readonly totals?: boolean | string;
  readonly sort?: {
    readonly key: string;
    readonly dir: "asc" | "desc";
  };
  readonly pageSize?: number;
  readonly page?: number;
  readonly pageCount?: number;
  readonly total?: number;
  readonly onPageChange?: (page: number) => void;
  readonly pager?: {
    readonly label?: "range" | "pages";
    readonly previous?: string;
    readonly next?: string;
  };
  readonly rowKey?: (row: T, index: number) => string;
  readonly rowTone?: (row: T) => RowTone | undefined;
  readonly density?: "regular" | "compact";
  readonly borders?: "rows" | "cells";
  readonly status?: "loading" | "error" | "ready";
  readonly onRetry?: () => void;
  readonly empty?: ReactNode;
  readonly error?: ReactNode;
  readonly actions?: ReactNode;
  readonly className?: string;
}
type Row$6 = object;
export declare function DataTable<T extends Row$6 = Readonly<Record<string, unknown>>>({ label, rows, columns, heading, columnHeaders, totals, sort, pageSize, page, pageCount, total, onPageChange, pager: words, rowKey, rowTone, density, borders, status, onRetry, empty, error, actions, className }: DataTableProps<T>): ReactElement;
type MetricName = "count" | `sum:${string}` | `average:${string}`;
type MetricSource = "aggregate" | "rows";
interface MetricOptions {
  readonly metric?: MetricName;
  readonly time?: string;
  readonly filters?: Query["filters"];
  readonly label?: string;
  readonly polarity?: MetricPolarity;
  readonly source?: MetricSource;
  readonly format?: (value: number) => string;
}
type MetricTone = "neutral" | "success" | "warning" | "danger";
interface MetricThresholds {
  readonly warning?: number;
  readonly danger?: number;
  readonly below?: boolean;
}
interface MetricDelta {
  readonly mode?: DeltaMode;
  readonly digits?: number;
  readonly fromZero?: DeltaFromZero;
  readonly arrow?: boolean | "diagonal";
  readonly sign?: "auto" | "always";
  readonly withoutPrevious?: string;
}
interface MetricValueOptions {
  readonly label: string;
  readonly value: number | string | null | undefined;
  readonly previous?: number | string | null;
  readonly format?: ValueFormat;
  readonly currency?: string;
  readonly scale?: MoneyScale;
  readonly exponent?: number;
  readonly digits?: number;
  readonly delta?: DeltaMode | MetricDelta | false;
  readonly versusLabel?: string;
  readonly icon?: ReactNode;
  readonly linkLabel?: string;
  readonly polarity?: MetricPolarity;
  readonly name?: string;
  readonly hint?: ReactNode;
  readonly missing?: string;
  readonly href?: string;
  readonly secondary?: ReactNode;
  readonly trend?: readonly number[];
  readonly tone?: MetricTone;
  readonly thresholds?: MetricThresholds;
  readonly status?: "loading" | "error" | "ready";
  readonly onRetry?: () => void;
}
interface MetricResourceProps extends MetricOptions, WidgetChrome {
  readonly resource: string;
  readonly variant?: "trend" | "number" | "today";
  readonly value?: never;
}
interface MetricValueProps extends MetricValueOptions, WidgetChrome {
  readonly resource?: never;
}
type MetricProps = MetricResourceProps | MetricValueProps;
export declare function Metric(props: MetricProps): ReactElement;
interface BreakdownResourceProps extends WidgetChrome {
  readonly resource: string;
  readonly field?: string;
  readonly filters?: Query["filters"];
  readonly label?: string;
  readonly time?: string | false;
}
interface BreakdownItem {
  readonly label: string;
  readonly value: number;
  readonly href?: string;
  readonly color?: string;
}
interface BreakdownValueProps extends WidgetChrome {
  readonly label: string;
  readonly items: readonly BreakdownItem[] | undefined;
  readonly format?: ValueFormat;
  readonly currency?: string;
  readonly scale?: MoneyScale;
  readonly exponent?: number;
  readonly hint?: string;
  readonly status?: "loading" | "error" | "ready";
  readonly onRetry?: () => void;
  readonly resource?: never;
}
type BreakdownProps = BreakdownResourceProps | BreakdownValueProps;
export declare function Breakdown(props: BreakdownProps): ReactElement;
type EnumValue = NonNullable<FieldDef["enumValues"]>[number];
interface FunnelResourceProps extends WidgetChrome {
  readonly resource: string;
  readonly field?: string;
  readonly steps?: readonly EnumValue[];
  readonly filters?: Query["filters"];
  readonly label?: string;
  readonly time?: string | false;
}
interface FunnelValueStep {
  readonly label: string;
  readonly name?: string;
  readonly value: number;
  readonly previous?: number;
  readonly href?: string;
}
interface FunnelValueProps extends WidgetChrome {
  readonly label: string;
  readonly steps: readonly FunnelValueStep[] | undefined;
  readonly format?: ValueFormat;
  readonly currency?: string;
  readonly scale?: MoneyScale;
  readonly exponent?: number;
  readonly status?: "loading" | "error" | "ready";
  readonly onRetry?: () => void;
  readonly resource?: never;
}
type FunnelProps = FunnelResourceProps | FunnelValueProps;
export declare function Funnel(props: FunnelProps): ReactElement;
interface LeaderboardItem {
  readonly label: string;
  readonly value: number | string;
  readonly previous?: number | string;
  readonly detail?: number | string;
  readonly href?: string;
  readonly image?: string;
  readonly status?: {
    readonly label: string;
    readonly tone?: StatusTone;
  };
}
interface LeaderboardValueProps extends WidgetChrome {
  readonly label: string;
  readonly description?: string;
  readonly items: readonly LeaderboardItem[] | undefined;
  readonly itemLabel?: string;
  readonly valueLabel?: string;
  readonly detailLabel?: string;
  readonly format?: ValueFormat;
  readonly currency?: string;
  readonly scale?: MoneyScale;
  readonly exponent?: number;
  readonly detailFormat?: ValueFormat;
  readonly limit?: number;
  readonly status?: "loading" | "error" | "ready";
  readonly onRetry?: () => void;
  readonly resource?: never;
}
type LeaderboardProps = LeaderboardResourceProps | LeaderboardValueProps;
interface LeaderboardResourceProps extends WidgetChrome {
  readonly resource: string;
  readonly by?: string;
  readonly sort?: string;
  readonly metric?: MetricName;
  readonly detail?: string;
  readonly limit?: number;
  readonly label?: string;
  readonly description?: string;
  readonly filters?: Query["filters"];
  readonly time?: string | false;
}
export declare function Leaderboard(props: LeaderboardProps): ReactElement;
interface WorkloadProps extends WidgetChrome {
  readonly resource: string;
  readonly by: string;
  readonly filters?: Query["filters"];
  readonly limit?: number;
  readonly label?: string;
}
export declare function Workload(props: WorkloadProps): ReactElement;
type Row$5 = Readonly<Record<string, unknown>>;
type RecordListColumn = string | {
  readonly id: string;
  readonly label: string;
  readonly render: (row: Row$5) => ReactNode;
  readonly align?: "start" | "end";
};
interface RecordListProps extends WidgetChrome {
  readonly resource: string;
  readonly variant?: "table" | "due" | "feed" | "rows";
  readonly filters?: Query["filters"];
  readonly sort?: Query["sort"];
  readonly columns?: readonly RecordListColumn[];
  readonly secondary?: string;
  readonly trailing?: string;
  readonly time?: string;
  readonly limit?: number;
  readonly pageSize?: number;
  readonly label?: string;
  readonly heading?: boolean;
  readonly count?: boolean;
  readonly footer?: {
    readonly label: string;
  };
  readonly open?: "page" | "peek";
}
export declare function RecordList(props: RecordListProps): ReactElement;
type Row$4 = Readonly<Record<string, unknown>>;
type QueueText = string | ((item: Row$4) => string);
interface QueueKind {
  readonly title: QueueText;
  readonly detail?: QueueText;
  readonly tone?: "critical" | "warning";
  readonly href?: string | ((item: Row$4) => string | undefined);
  readonly sort?: {
    readonly field: string;
    readonly dir: "asc" | "desc";
  };
}
interface QueueOverflow {
  readonly counts: Readonly<Record<string, number | null | undefined>> | null | undefined;
  readonly lines: Readonly<Record<string, {
    readonly text: string;
    readonly href?: string;
  }>>;
}
interface AlertQueuesProps {
  readonly label: string;
  readonly items: readonly Row$4[] | null | undefined;
  readonly kinds: Readonly<Record<string, QueueKind>>;
  readonly kindField?: string;
  readonly overflow?: QueueOverflow;
  readonly empty?: string | {
    readonly title: string;
    readonly description?: string;
  };
  readonly currency?: string;
  readonly scale?: MoneyScale;
  readonly exponent?: number;
  readonly className?: string;
}
interface QueuesProps extends Partial<Omit<AlertQueuesProps, "label">> {
  readonly label?: string;
  readonly views?: readonly {
    readonly resource: string;
    readonly view: string;
  }[];
}
export declare function Queues({ label, views, kinds, items, ...alerts }: QueuesProps): ReactElement;
interface MetricSeries {
  readonly points: readonly SeriesPoint[];
  readonly current: number;
  readonly previous: number;
  readonly change: number | null;
  readonly daily: readonly AggregateBucket[];
}
interface MetricFormat {
  readonly label: string;
  readonly money: boolean;
  readonly value: (value: number) => string;
  readonly tick: (value: number) => string;
  readonly date: (key: string) => string;
}
type HeadlessStatus = "loading" | "ready" | "unsupported" | "failed";
interface AggregateState {
  readonly status: HeadlessStatus;
  readonly buckets: readonly AggregateBucket[];
  readonly retry: () => void;
}
interface MetricState {
  readonly status: HeadlessStatus;
  readonly series: MetricSeries | undefined;
  readonly format: MetricFormat;
  readonly retry: () => void;
}
export declare function useAggregate(resource: string, request: AggregateRequest): AggregateState;
export declare function useMetric(options: MetricOptions & {
  readonly resource: string;
}): MetricState;
type ChartBucket = "hour" | "day" | "week" | "month";
type ChartKind = "line" | "area" | "bar" | "stacked-bar";
type ChartRow = Readonly<Record<string, unknown>>;
interface ChartSeries {
  readonly key: string;
  readonly label?: string;
  readonly compare?: string;
  readonly color?: string;
  readonly dash?: boolean;
}
interface ChartReference {
  readonly value: number;
  readonly label?: string;
  readonly tone?: "neutral" | "warning" | "danger";
}
interface ChartValue {
  readonly key: string;
  readonly label: string;
  readonly color: string;
  readonly value: number;
  readonly text: string;
  readonly previous?: number;
  readonly previousText?: string;
}
interface ChartPoint {
  readonly index: number;
  readonly label: string;
  readonly date: Date | undefined;
  readonly row: ChartRow;
  readonly values: readonly ChartValue[];
}
interface ChartLegendItem {
  readonly key: string;
  readonly label: string;
  readonly color: string;
  readonly compare: boolean;
  readonly dash: boolean;
  readonly shown: boolean;
  readonly total?: string;
}
interface ChartAxis {
  readonly x?: false | ((value: Date | string) => string);
  readonly y?: false | ((value: number) => string);
}
interface ChartOptions {
  readonly kind?: ChartKind;
  readonly label?: string;
  readonly bucket?: ChartBucket;
  readonly format?: ValueFormat;
  readonly currency?: string;
  readonly scale?: MoneyScale;
  readonly exponent?: number;
  readonly compareLabel?: string;
  readonly tooltip?: (point: ChartPoint) => ReactNode;
  readonly tooltipTitle?: (point: ChartPoint) => string;
  readonly legend?: boolean | "toggle" | "totals" | ((items: readonly ChartLegendItem[]) => ReactNode);
  readonly description?: string;
  readonly summary?: ReactNode | ((points: readonly ChartPoint[]) => ReactNode);
  readonly axis?: ChartAxis;
  readonly empty?: ReactNode;
  readonly references?: readonly ChartReference[];
  readonly domain?: readonly [number, number];
  readonly className?: string;
}
interface ChartData {
  readonly data: readonly object[] | undefined;
  readonly x: string;
  readonly series: readonly (string | ChartSeries)[];
  readonly status?: "loading" | "error" | "ready";
  readonly onRetry?: () => void;
}
type SparklineKind = "line" | "area" | "bar";
interface SparklineOptions {
  readonly kind?: SparklineKind;
  readonly label?: string;
  readonly format?: ValueFormat;
  readonly currency?: string;
  readonly scale?: MoneyScale;
  readonly exponent?: number;
  readonly bucket?: ChartBucket;
  readonly height?: number;
  readonly highlight?: "last";
  readonly className?: string;
}
interface SparklineData {
  readonly data: readonly number[] | readonly object[] | undefined;
  readonly x?: string;
  readonly y?: string;
}
interface ChartHeading {
  readonly title?: string;
  readonly actions?: ReactNode;
}
type ChartDataProps = ChartOptions & ChartData & ChartHeading & {
  readonly resource?: never;
};
type ChartResourceProps = ChartOptions & MetricOptions & ChartHeading & {
  readonly resource: string;
  readonly data?: never;
  readonly x?: never;
  readonly series?: never;
};
type ChartProps = ChartDataProps | ChartResourceProps;
export declare function Chart(props: ChartProps): ReactElement | null;
type SparklineDataProps = SparklineOptions & SparklineData & {
  readonly resource?: never;
};
type SparklineResourceProps = SparklineOptions & MetricOptions & {
  readonly resource: string;
  readonly data?: never;
  readonly x?: never;
  readonly y?: never;
};
type SparklineProps = SparklineDataProps | SparklineResourceProps;
export declare function Sparkline(props: SparklineProps): ReactElement | null;
interface ListBannerProps {
  readonly resource: string;
  readonly banner?: ListBannerRule;
  readonly filters?: readonly MetricFilter[];
  readonly search?: string;
  readonly className?: string;
}
export declare function ListBanner({ banner, ...props }: ListBannerProps): ReactElement | null;
interface ListMetaOptions {
  readonly filters?: readonly MetricFilter[];
  readonly search?: string;
}
interface ListMetaState {
  readonly meta: ListMeta;
  readonly status: "loading" | "error" | "ready";
  readonly refetch: () => void;
}
export declare function useListMeta(resource: string, options?: ListMetaOptions): ListMetaState;
type Row$3 = Readonly<Record<string, unknown>>;
interface StatusSectionProps extends WidgetChrome {
  readonly resource: string;
  readonly title?: string;
  readonly description?: string | false;
  readonly limit?: number;
  readonly heading?: boolean;
  readonly renderRow?: (row: Row$3, def: ResourceDef) => ReactNode;
}
interface StatusBoardProps {
  readonly resources?: readonly string[];
  readonly title?: string;
  readonly description?: string;
  readonly limit?: number;
  readonly className?: string;
  readonly children?: ReactNode;
}
export declare function StatusSection(props: StatusSectionProps): ReactElement;
export declare function StatusBoard({ resources, title, description, limit, className, children }: StatusBoardProps): ReactElement;
export declare function useCurrentUser(): AuthUser | undefined;
interface KeyNumbersProps {
  readonly resource: string;
  readonly id: string | number;
}
export declare function KeyNumbers({ resource: name, id }: KeyNumbersProps): ReactElement | null;
type Row$2 = Readonly<Record<string, unknown>>;
interface OperationSectionProps extends OperationSectionSource {
  readonly resource: string;
  readonly id: Id;
  readonly record?: Row$2;
  readonly limit?: number;
  readonly className?: string;
}
export declare function OperationSection({ resource: name, id, record, limit, className, ...source }: OperationSectionProps): ReactElement;
interface LifecycleTimelineProps {
  readonly resource: string;
  readonly id: Id;
  readonly field?: string;
  readonly timeline?: LifecycleTimelineSetting | boolean;
  readonly className?: string;
}
export declare function LifecycleTimeline({ resource: name, id, field, timeline, className }: LifecycleTimelineProps): ReactElement | null;
type Row$1 = Readonly<Record<string, unknown>>;
interface RelatedCountsProps {
  readonly record: Row$1;
  readonly items: readonly RelatedCount[];
  readonly className?: string;
}
export declare function RelatedCounts({ record, items, className }: RelatedCountsProps): ReactElement;
type Row = Readonly<Record<string, unknown>>;
interface SettingsDocumentProps {
  readonly document: string;
  readonly keys?: Row;
  readonly poll?: number | false;
  readonly className?: string;
}
export declare function SettingsDocument({ document: name, keys: given, poll, className }: SettingsDocumentProps): ReactElement;
export { type AccountMenuItem, type AccountMenuProps, type ActionButtonProps, type ActionConfirm, type ActionFeedbackProps, type ActionFinished, type ActionInput, type ActionOptions, type ActionState, type AdmigoAppProps, type AdmigoBadgeProps, type AdmigoLayoutProps, type AdmigoMessages, type AdmigoPage, type AggregateState, type AppFormat, type AuthChoice, type AuthConfig, type AuthMechanism, type AuthUser, type AutoRefresh, type BandMetric, type BreakdownItem, type BreakdownProps, type BreakdownResourceProps, type BreakdownValueProps, type ButtonProps, type CalloutProps, type CalloutTone, type CardParts, type CardSettings, type CellFormat, type CellStatus, type CellTones, type ChangedGuard, type ChangedNoticeProps, type ChartPoint, type ChartProps, type ChartReference, type ChartSeries, type ChartViewProps, type ChecklistOption, type CopyButtonProps, type CreateFormContext, type DashboardPeriod, type DashboardProps, type DashboardRowProps, type DataTableColumn, type DataTableProps, type DeltaFromZero, type DeltaMode, type DialogProps, type DirectoryViewProps, type DisclosureProps, type EmptyStateProps, type EndpointFiltersProps, type EndpointOptions, type EndpointPage, type EndpointPaging, type EndpointState, type EntityMarkProps, type ErrorStateProps, type FactItem, type FactsProps, type FaviconProvider, type FeedItemSlot, type FeedViewProps, type FieldChange, type FieldChecklistProps, type FieldDisplay, type FieldKind, type FieldSettings, type FieldShape, type FieldValueProps, type FormFieldProps, type FormPreview, type FormRowProps, type FormSettings, type FormValues, type FunnelProps, type FunnelResourceProps, type FunnelValueProps, type FunnelValueStep, type GalleryCardSlot, type GalleryViewProps, type HeaderProps, type HintProps, type IconRailProps, type ItemListItem, type ItemListProps, type ItemTemplate, type ItemTemplatePart, type JsonViewerProps, type KbdProps, type KeyNumbersProps, type KindContext, type KindDefinition, type KindFilterOp, type KindFilterProps, type KindFormat, type KindInputProps, type KindOption, type KindValueProps, type LeaderboardItem, type LeaderboardProps, type LeaderboardResourceProps, type LeaderboardValueProps, type LifecycleTimelineProps, type LifecycleTimelineSetting, type ListArchetype, type ListBannerContent, type ListBannerProps, type ListBannerRule, type ListMeta, type ListMetaState, type ListSectionContext, type ListSettings, type LookupViewProps, type MainProps, type MapViewProps, type MarkdownProps, type MetricDelta, type MetricProps, type MetricResourceProps, type MetricState, type MetricThresholds, type MetricTone, type MetricValueProps, type MetricsBandProps, type MoneyScale, type NavigationLink, type NavigationProps, type NavigationSection, type ObjectListItem, type ObjectListProps, type ObjectListVariant, type OperationFormProps, type OperationSectionProps, type OperationSectionSource, type PageCrumb, type PeriodCompare, type PeriodPreset, type PeriodRange, type PeriodRangeCaption, type PeriodRangeCopy, type PeriodState, type PreformattedProps, type ProgressProps, type QueueKind, type QueueOverflow, type QueueText, type QueuesProps, type RecordFieldSectionContext, type RecordHeaderItem, type RecordHref, type RecordHrefOptions, type RecordLayoutProps, type RecordListColumn, type RecordListProps, type RecordNumberSetting, type RecordPeekContentProps, type RecordPeekControls, type RecordSectionContext, type RecordSectionSlot, type RecordSections, type RecordSettings, type RecordShape, type RecordSlot, type RecordTabSetting, type RefreshButtonProps, type RefreshNoticeProps, type RelatedCount, type RelatedCountsProps, type ResourceFormProps, type ResourceViewProps, type ResourceViewState, type RowTone, type RowToneRule, type ScheduleViewProps, type ScopeSetting, type SectionPanelProps, type SegmentedControlProps, type SegmentedOption, type SelectListItem, type SelectListProps, type SettingsDocumentProps, type SettingsViewProps, type ShellControls, type ShellProps, type ShortcutOptions, type SidebarProps, type SignInFailure, type SignInHeadingProps, type SignInImage, type SignInMethodsProps, type SignInOption, type SignInPanelProps, type SignInPasswordValues, type SignInProviderButtonProps, ProviderMark as SignInProviderMark, type ProviderMarkProps as SignInProviderMarkProps, type SignInScreenOptions, type SignInScreenProps, type SignInState, type SignedImageProps, type SiteIconProps, type SiteSetting, type SparklineProps, type StackProps, type StatusBoardProps, type StatusProps, type StatusSectionProps, type StatusTone, type TabItem, type TableViewProps, type TabsProps, type Tenant, type TenantConfig, type TextProps, type TextTone, type ThemeControls, type ThreadBadge, type ThreadPlan, type ThreadProps, type ThreadSettings, type ThreadsSettings, type ToastOptions, type TopBarProps, type UiLocale, type ValueFormat, type WorkloadProps, type WorkspaceControls, type WorkspaceSwitcherProps, pageToast as toast, useAppFormat as useFormat };