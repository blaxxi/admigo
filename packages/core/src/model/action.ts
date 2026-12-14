import type { Translation } from "./translation.js";
import type { FieldDef } from "./resource.js";
import type { Rule } from "./rule.js";

export type ActionPlacement = "list" | "row" | "detail" | "menu" | "bulk";

export interface ActionConfirm {
  readonly title: string;
  readonly titleTranslation?: Translation;
  readonly body?: string;
  readonly typeToConfirm?: string;
  readonly preview?: string;
  readonly submit?: string;
  readonly pending?: string;
  readonly facts?: readonly {
    readonly label: string;
    readonly value: string;
    readonly aside?: string;
  }[];
  readonly factsLayout?: "rows" | "stacked";
  readonly closeOnError?: boolean;
}

export type ActionInputSource = string | number | boolean | null | readonly string[];

export interface ActionParamSource {
  readonly resource: string;
}

export interface ActionResult {
  readonly path?: string;
  readonly copy?: boolean;
  readonly once?: boolean;
  readonly title?: string;
  readonly description?: string;
  readonly warning?: { readonly title: string; readonly body?: string };
  readonly done?: string;
}

export interface ActionRedirect {
  readonly from?: string;
  readonly returnParam?: string;
}

export interface ActionSuccessLink {
  readonly label: string;
  readonly href: string;
}

export interface ActionReviewValue {
  readonly sum: readonly string[];
  readonly abs?: boolean;
}

export interface ActionReview {
  readonly title?: string;
  readonly body?: string;
  readonly bodyWhen?: readonly { readonly when: Rule; readonly text: string }[];
  readonly values?: Readonly<Record<string, ActionReviewValue>>;
  readonly checks?: readonly {
    readonly when: Rule;
    readonly message: string;
    readonly field?: string;
  }[];
  readonly notices?: readonly { readonly when: Rule; readonly text: string }[];
  readonly facts?: ActionConfirm["facts"];
  readonly submit?: string;
  readonly fresh?: boolean;
}

export interface ActionIdempotencyKey {
  readonly field: string;
  readonly prefix?: string;
}

export interface ActionConflict {
  readonly lookup: string;
  readonly query?: Readonly<Record<string, string>>;
  readonly items?: string;
  readonly where?: Rule;
  readonly match: readonly string[];
  readonly found?: string;
  readonly mismatch?: string;
  readonly missing?: string;
  readonly unresolved?: { readonly when: Rule; readonly text: string };
}

export interface ActionSafety {
  readonly review?: ActionReview;
  readonly idempotencyKey?: ActionIdempotencyKey;
  readonly conflict?: ActionConflict;
  readonly lockAfterAmbiguous?: readonly string[];
}

export type ActionFieldPatch = Partial<Omit<FieldDef, "name" | "relation">>;

export interface ActionVariant extends ActionSafety {
  readonly label: string;
  readonly hint?: string;
  readonly input?: Readonly<Record<string, ActionInputSource>>;
  readonly visibleWhen?: Rule;
  readonly disabledWhen?: Rule;
  readonly disabledReason?: string;
  readonly destructive?: boolean;
  readonly confirm?: ActionConfirm;
  readonly successMessage?: string | false;
  readonly successLink?: ActionSuccessLink;
  readonly fields?: Readonly<Record<string, ActionFieldPatch>>;
}

export interface ActionBehavior extends ActionSafety {
  readonly input?: Readonly<Record<string, ActionInputSource>>;
  readonly params?: Readonly<Record<string, ActionParamSource>>;
  readonly result?: ActionResult;
  readonly redirect?: ActionRedirect;
  readonly disabledWhen?: Rule;
  readonly disabledReason?: string;
  readonly items?: string;
}

export interface ActionDef extends ActionBehavior {
  readonly operationId: string;
  readonly resource?: string;
  readonly label: string;
  readonly placement: readonly ActionPlacement[];
  readonly destructive: boolean;
  readonly confirm?: ActionConfirm;
  readonly visibleWhen?: Rule;
  readonly successMessage?: string | false;
  readonly successLink?: ActionSuccessLink;
  readonly menu?: string;
  readonly menuHeading?: string;
  readonly hint?: string;
  readonly explicit?: true;
  readonly fields?: Readonly<Record<string, ActionFieldPatch>>;
}
