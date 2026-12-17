import { ConfigOverrides, GeneratedConfig, ResolvedConfig, ResourceDef } from "@admigo/core";
import { GraphqlAdapterOptions } from "@admigo/core/graphql";
import { RestAdapterOptions } from "@admigo/core/openapi";
import { PostgrestAdapterOptions } from "@admigo/core/postgrest";
import { Agent, Command } from "package-manager-detector";
import { z } from "zod";
interface FileChange {
    path: string;
    before: string | null;
    after: string;
    diff: string;
}
export declare function assertRegularPath(path: string): Promise<void>;
export declare function applyChanges(changes: readonly FileChange[]): Promise<void>;
export declare const managers: readonly [
    "npm",
    "pnpm",
    "yarn",
    "yarn@berry",
    "bun"
];
type Manager = (typeof managers)[number];
export declare function commandFor(manager: Agent, command: Command, args: string[]): {
    args: string[];
    command: string;
};
export declare function runManager(manager: Manager, cwd: string, command: Command, args?: string[], options?: {
    capture?: boolean;
}): Promise<import("tinyexec").Output>;
export declare function nextSteps(project: {
    layout: string;
    manager: Manager;
    root: string;
}, directory: string, workspace: "member" | "standalone" | undefined, source: string, task: "dev" | "build"): {
    args: string[];
    command: string;
    cwd: string;
}[];
export declare const sourceKinds: readonly [
    "openapi",
    "postgrest",
    "graphql",
    "code",
    "probe",
    "manual"
];
export declare const installationSchema: z.ZodObject<{
    audience: z.ZodString;
    auth: z.ZodEnum<{
        "api-key": "api-key";
        basic: "basic";
        bearer: "bearer";
        cookie: "cookie";
        custom: "custom";
        gateway: "gateway";
        oidc: "oidc";
    }>;
    dangerousActions: z.ZodEnum<{
        "soft-delete": "soft-delete";
        confirm: "confirm";
        disabled: "disabled";
    }>;
    defaults: z.ZodObject<{
        currency: z.ZodString;
        dataSize: z.ZodString;
        deploy: z.ZodString;
        favicons: z.ZodOptional<z.ZodEnum<{
            google: "google";
            off: "off";
        }>>;
        format: z.ZodOptional<z.ZodUnion<readonly [
            z.ZodLiteral<"browser">,
            z.ZodObject<{
                currency: z.ZodOptional<z.ZodString>;
                currencyDisplay: z.ZodOptional<z.ZodEnum<{
                    code: "code";
                    name: "name";
                    narrowSymbol: "narrowSymbol";
                    symbol: "symbol";
                }>>;
                date: z.ZodOptional<z.ZodString>;
                dateTime: z.ZodOptional<z.ZodString>;
                hour12: z.ZodOptional<z.ZodBoolean>;
                locale: z.ZodOptional<z.ZodString>;
                numberGrouping: z.ZodOptional<z.ZodBoolean>;
            }, z.core.$strict>
        ]>>;
        languages: z.ZodArray<z.ZodString>;
        look: z.ZodEnum<{
            dark: "dark";
            light: "light";
            switch: "switch";
            system: "system";
        }>;
        resources: z.ZodArray<z.ZodString>;
        timezone: z.ZodString;
        url: z.ZodString;
    }, z.core.$strip>;
    directory: z.ZodString;
    environment: z.ZodEnum<{
        development: "development";
        production: "production";
        staging: "staging";
    }>;
    liveRead: z.ZodBoolean;
    nonProductionOrigin: z.ZodOptional<z.ZodString>;
    sensitiveFields: z.ZodArray<z.ZodString>;
    source: z.ZodObject<{
        baseUrl: z.ZodString;
        collection: z.ZodOptional<z.ZodEnum<{
            array: "array";
            data: "data";
        }>>;
        input: z.ZodOptional<z.ZodString>;
        kind: z.ZodEnum<{
            code: "code";
            graphql: "graphql";
            manual: "manual";
            openapi: "openapi";
            postgrest: "postgrest";
            probe: "probe";
        }>;
        recipe: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>;
    starHintShown: z.ZodBoolean;
    tenancy: z.ZodString;
    version: z.ZodLiteral<1>;
    workspace: z.ZodOptional<z.ZodEnum<{
        member: "member";
        standalone: "standalone";
    }>>;
}, z.core.$strip>;
type Installation = z.infer<typeof installationSchema>;
type SourceKind = (typeof sourceKinds)[number];
export declare function defaults(directory: string, baseUrl: string): Installation;
type SourceAdapterOptions = PostgrestAdapterOptions | GraphqlAdapterOptions;
type Metadata$1 = Omit<GeneratedConfig, "resources"> & {
    resources: readonly (ResourceDef & {
        source: SourceKind;
    })[];
};
interface SourceResult {
    generated: Metadata$1;
    document?: unknown;
    mapping?: RestAdapterOptions["mapping"];
    adapterOptions?: SourceAdapterOptions;
    declaredServers?: string[];
    collection?: "array" | "data";
    warnings: string[];
}
interface ReadPermission {
    origin?: string;
    nonProductionOrigin?: string;
    allowRead?: boolean;
    allowProduction?: boolean;
    environment?: Installation["environment"];
}
interface Prompter {
    text(message: string, value: string): Promise<string>;
    select(message: string, options: {
        label: string;
        value: string;
    }[], initialValue?: string): Promise<string>;
    confirm(message: string): Promise<boolean>;
    note(message: string): void;
}
export declare const NAVIGATION_CHOICES: readonly [
    "rewrite",
    "drop",
    "keep"
];
type NavigationChoice = (typeof NAVIGATION_CHOICES)[number];
interface Project {
    root: string;
    manager: Manager;
    packageManager?: string;
    layout: "workspace" | "monolith" | "split" | "single";
    directory: string;
    backend: string;
    framework?: string;
    graphql?: boolean;
}
export declare const projectSchema: z.ZodObject<{
    backend: z.ZodString;
    directory: z.ZodString;
    framework: z.ZodOptional<z.ZodString>;
    graphql: z.ZodOptional<z.ZodBoolean>;
    layout: z.ZodEnum<{
        monolith: "monolith";
        single: "single";
        split: "split";
        workspace: "workspace";
    }>;
    manager: z.ZodEnum<{
        "yarn@berry": "yarn@berry";
        bun: "bun";
        npm: "npm";
        pnpm: "pnpm";
        yarn: "yarn";
    }>;
    packageManager: z.ZodOptional<z.ZodString>;
    root: z.ZodString;
}, z.core.$strip>;
export declare function detectProject(cwd: string, userAgent?: string | null): Promise<Project>;
export declare function proposedSource(project: Project, log: (text: string) => void): Promise<Installation["source"]>;
export declare function appDirectory(cwd: string, dir?: string): Promise<string>;
interface LoadedConfig {
    readonly directory: string;
    readonly installation: unknown;
    readonly generated: Metadata$1;
    readonly overrides: ConfigOverrides;
    readonly userOverrides: ConfigOverrides;
    readonly restOptions: RestAdapterOptions | SourceAdapterOptions;
    resolved: ResolvedConfig;
}
interface LoadedApp extends LoadedConfig {
    readonly installation: Installation;
}
export declare function loadApp(directory: string): Promise<LoadedApp>;
export declare function savedReadPermission(directory: string, permission: ReadPermission): Promise<ReadPermission>;
interface BuildingBlock {
    readonly name: string;
    readonly group: "frame" | "navigation" | "header" | "account" | "insights" | "views" | "pages" | "forms" | "sign-in";
    readonly summary: string;
    readonly usage: string;
}
interface FieldKindEntry {
    readonly name: string;
    readonly summary: string;
    readonly usage: string;
}
export declare const shells: readonly [
    "sidebar",
    "rail",
    "top"
];
type ShellKind = (typeof shells)[number];
export declare const schemes: readonly [
    "switch",
    "light",
    "dark",
    "system"
];
type SchemeKind = (typeof schemes)[number];
export declare function lookOptions(): {
    readonly presets: readonly {
        readonly id: string;
        readonly name: string;
        readonly summary: string;
    }[];
    readonly schemes: readonly {
        readonly id: SchemeKind;
        readonly label: string;
    }[];
    readonly shells: readonly {
        readonly id: ShellKind;
        readonly label: string;
    }[];
};
interface InitOptions {
    cwd?: string;
    dir?: string;
    source?: SourceKind;
    input?: string;
    baseUrl?: string;
    yes?: boolean;
    refresh?: boolean;
    dryRun?: boolean;
    install?: boolean;
    registerWorkspace?: boolean;
    workspace?: "member" | "standalone";
    starHint?: boolean;
    allowRead?: boolean;
    allowProduction?: boolean;
    environment?: Installation["environment"];
    recipe?: string;
    preset?: string;
    from?: string;
    tarballs?: string;
    accent?: string;
    shell?: string;
    scheme?: string;
    signIn?: string;
    format?: string;
    favicons?: string;
    answers?: Partial<Installation>;
    navigation?: NavigationChoice;
}
interface InitIO {
    log?: (message: string) => void;
    prompt?: Prompter;
    execute?: typeof runManager;
    plan?: boolean;
    checkSource?: (source: Installation["source"], root: string) => Promise<void>;
}
interface InitResult {
    directory: string;
    state: Installation;
    generated: SourceResult["generated"];
    summary?: string[];
    applied?: boolean;
}
interface PlannedInitResult extends InitResult {
    changes: FileChange[];
    kept: string[];
}
export declare function init(options: InitOptions, io: InitIO & {
    plan: true;
}): Promise<PlannedInitResult>;
export declare function init(options: InitOptions, io?: InitIO): Promise<InitResult | PlannedInitResult>;
export declare const recipeNames: readonly [
    "laravel",
    "fastapi"
];
export declare function assertRead(input: string, permission: ReadPermission): void;
export declare function probe(input: string, options: ReadPermission & {
    cwd?: string;
    output?: string;
    yes?: boolean;
}, io?: {
    log?: (message: string) => void;
    prompt?: Prompter;
}): Promise<Metadata$1>;
export declare function validate(options: {
    cwd?: string;
    dir?: string;
    skipSteiger?: boolean;
}, io?: {
    execute?: typeof runManager;
    log?: (message: string) => void;
}): Promise<readonly import("@admigo/core").ConfigIssue[]>;
interface DoctorResult {
    readonly lines: string[];
    readonly problems: string[];
}
export declare function doctor(options: ReadPermission & {
    checkUpdates?: boolean;
    cwd?: string;
    dir?: string;
}, io?: {
    latest?: (manager: Manager, cwd: string, tag: string) => Promise<string>;
    log?: (message: string) => void;
}): Promise<DoctorResult>;
interface CheckUiOptions {
    readonly cwd?: string;
    readonly dir?: string;
    readonly url?: string;
    readonly routes?: readonly string[];
    readonly only?: readonly string[];
    readonly viewports?: string;
    readonly schemes?: string;
    readonly sidebars?: string;
    readonly storageState?: string;
    readonly out?: string;
    readonly localOnly?: boolean;
    readonly strict?: boolean;
    readonly skip?: readonly string[];
    readonly allowlist?: string;
    readonly concurrency?: number;
    readonly signIn?: SignInCredentials;
}
interface SignInCredentials {
    readonly username?: string;
    readonly password?: string;
    readonly apiKey?: string;
}
interface CheckUiResult {
    readonly violations: number;
    readonly errors: number;
    readonly failed: boolean;
    readonly lines: readonly string[];
}
interface CheckUiIo {
    readonly log?: (message: string) => void;
    readonly playwright?: () => Promise<unknown>;
    readonly axe?: boolean;
}
export declare function credentialsFromEnv(env?: Readonly<Record<string, string | undefined>>): SignInCredentials | undefined;
export declare function checkUi(options: CheckUiOptions, io?: CheckUiIo): Promise<CheckUiResult>;
export declare function conform(url: string, options: ReadPermission & {
    cwd?: string;
    dir?: string;
    fixture?: string;
}, io?: {
    log?: (message: string) => void;
}): Promise<void>;
export declare function isInside(root: string, path: string): boolean;
export declare class InstallerError extends Error {
    readonly code: string;
    readonly safeMessage: string;
    readonly diagnostics?: string[];
    constructor(code: string, safeMessage: string, details?: {
        diagnostics?: string[];
        message?: string;
    });
}
export declare function componentsList(): readonly BuildingBlock[];
export declare function kindsList(): readonly FieldKindEntry[];
export declare function acquireInstallLock(directory: string, owner: string): Promise<() => Promise<void>>;
interface FieldSummary {
    readonly name: string;
    readonly type: string;
    readonly format?: string;
    readonly required: boolean;
    readonly readOnly: boolean;
    readonly writeOnly?: boolean;
    readonly enum?: readonly string[];
    readonly relation?: string;
    readonly fields?: readonly string[];
}
interface OperationSummary {
    readonly id: string;
    readonly method: string;
    readonly path: string;
    readonly scope: string;
    readonly crud?: string;
    readonly label: string;
    readonly params: readonly {
        in: string;
        name: string;
        required: boolean;
        type: string;
    }[];
    readonly body?: readonly string[];
}
interface ResourceBrief {
    readonly name: string;
    readonly label: string;
    readonly path: string;
    readonly idField: string;
    readonly fields: number;
    readonly crud: readonly string[];
    readonly off?: readonly string[];
    readonly operations: number;
}
interface ResourceDetail extends Omit<ResourceBrief, "fields" | "operations"> {
    readonly fields: readonly FieldSummary[];
    readonly relations: readonly {
        kind: string;
        name: string;
        resource: string;
    }[];
    readonly operations: readonly OperationSummary[];
}
interface Description {
    readonly resources: readonly ResourceBrief[];
    readonly resource?: ResourceDetail;
}
export declare const descriptionSchema: z.ZodObject<{
    resource: z.ZodOptional<z.ZodObject<{
        crud: z.ZodArray<z.ZodString>;
        fields: z.ZodArray<z.ZodObject<{
            enum: z.ZodOptional<z.ZodArray<z.ZodString>>;
            fields: z.ZodOptional<z.ZodArray<z.ZodString>>;
            format: z.ZodOptional<z.ZodString>;
            name: z.ZodString;
            readOnly: z.ZodBoolean;
            relation: z.ZodOptional<z.ZodString>;
            required: z.ZodBoolean;
            type: z.ZodString;
            writeOnly: z.ZodOptional<z.ZodBoolean>;
        }, z.core.$strip>>;
        idField: z.ZodString;
        label: z.ZodString;
        name: z.ZodString;
        off: z.ZodOptional<z.ZodArray<z.ZodString>>;
        operations: z.ZodArray<z.ZodObject<{
            body: z.ZodOptional<z.ZodArray<z.ZodString>>;
            crud: z.ZodOptional<z.ZodString>;
            id: z.ZodString;
            label: z.ZodString;
            method: z.ZodString;
            params: z.ZodArray<z.ZodObject<{
                in: z.ZodString;
                name: z.ZodString;
                required: z.ZodBoolean;
                type: z.ZodString;
            }, z.core.$strip>>;
            path: z.ZodString;
            scope: z.ZodString;
        }, z.core.$strip>>;
        path: z.ZodString;
        relations: z.ZodArray<z.ZodObject<{
            kind: z.ZodString;
            name: z.ZodString;
            resource: z.ZodString;
        }, z.core.$strip>>;
    }, z.core.$strip>>;
    resources: z.ZodArray<z.ZodObject<{
        crud: z.ZodArray<z.ZodString>;
        fields: z.ZodNumber;
        idField: z.ZodString;
        label: z.ZodString;
        name: z.ZodString;
        off: z.ZodOptional<z.ZodArray<z.ZodString>>;
        operations: z.ZodNumber;
        path: z.ZodString;
    }, z.core.$strip>>;
}, z.core.$strip>;
type Metadata = Pick<GeneratedConfig, "resources" | "operations">;
export declare function describeMetadata(metadata: Metadata, resource?: string): Description;
export declare const formatPresets: {
    readonly european: {
        readonly date: "dd.MM.yyyy";
        readonly dateTime: "dd.MM.yyyy HH:mm";
        readonly hour12: false;
        readonly locale: "fr-FR";
    };
    readonly iso: {
        readonly date: "yyyy-MM-dd";
        readonly dateTime: "yyyy-MM-dd HH:mm";
        readonly hour12: false;
    };
    readonly us: {
        readonly date: "MM/dd/yyyy";
        readonly dateTime: "MM/dd/yyyy h:mm a";
        readonly hour12: true;
        readonly locale: "en-US";
    };
};
export declare const formatNames: readonly [
    "browser",
    ...string[]
];
export type { CheckUiOptions, CheckUiResult, Description, FileChange, InitOptions, SignInCredentials };
