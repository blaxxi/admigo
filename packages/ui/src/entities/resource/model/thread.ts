import { nameWords } from "@admigo/core/primitives";
import type { FieldDef } from "@admigo/core";
import { isGallery } from "./gallery";

export interface ThreadPlan {
  readonly parts: readonly FieldDef[];
  readonly body: FieldDef;
  readonly speaker?: FieldDef;
  readonly time?: FieldDef;
  readonly attachments?: FieldDef;
  readonly order?: FieldDef;
}

const BODY_WORDS: ReadonlySet<string> = new Set(["content", "body", "text", "message"]);
const SPEAKER_WORDS: ReadonlySet<string> = new Set(["role", "sender", "author", "from", "speaker"]);
const ORDER_WORDS: ReadonlySet<string> = new Set(["position", "order", "sequence", "index"]);
const TEXTS: ReadonlySet<FieldDef["type"]> = new Set(["string", "text"]);
const SPEAKERS: ReadonlySet<FieldDef["type"]> = new Set(["enum", "string", "relation"]);
const TIMES: ReadonlySet<FieldDef["type"]> = new Set(["datetime"]);
const PATH_SEPARATOR = ".";

function named(
  fields: readonly FieldDef[],
  words: ReadonlySet<string>,
  types: ReadonlySet<FieldDef["type"]>,
) {
  return fields.find(
    (field) => types.has(field.type) && nameWords(field.name).some((word) => words.has(word)),
  );
}

export function messagePlan(parts: readonly FieldDef[]): ThreadPlan | undefined {
  const body = named(parts, BODY_WORDS, TEXTS);
  const speaker = named(parts, SPEAKER_WORDS, SPEAKERS);
  if (body === undefined || speaker === undefined) return undefined;
  const time = parts.find((part) => TIMES.has(part.type));
  const attachments = parts.find(isGallery);
  const order = named(parts, ORDER_WORDS, new Set(["integer", "number"]));
  return {
    parts,
    body,
    speaker,
    ...(time === undefined ? {} : { time }),
    ...(attachments === undefined ? {} : { attachments }),
    ...(order === undefined ? {} : { order }),
  };
}

const OUR_SIDE: ReadonlySet<string> = new Set([
  "assistant",
  "agent",
  "bot",
  "ai",
  "model",
  "system",
  "tool",
  "function",
  "staff",
  "admin",
  "support",
  "operator",
]);
const QUIET_SPEAKERS: ReadonlySet<string> = new Set(["system", "tool", "function"]);

export interface SpeakerAlign {
  readonly by: string;
  readonly end: readonly string[];
}

export function speakerAlign(plan: ThreadPlan): SpeakerAlign | undefined {
  const speaker = plan.speaker;
  const values = speaker?.type === "enum" ? (speaker.enumValues ?? []).map(String) : [];
  const ours = values.filter((value) => OUR_SIDE.has(value.toLowerCase()));
  if (speaker === undefined || ours.length === 0 || ours.length === values.length) return undefined;
  return { by: speaker.name, end: ours };
}

export function isQuietSpeaker(value: unknown): boolean {
  return typeof value === "string" && QUIET_SPEAKERS.has(value.toLowerCase());
}

export function threadPlan(field: FieldDef): ThreadPlan | undefined {
  if (field.type !== "list" || field.items?.type !== "object") return undefined;
  return messagePlan(field.items.fields ?? []);
}

export function partAt(parts: readonly FieldDef[], path: string): FieldDef | undefined {
  const [head, ...rest] = path.split(PATH_SEPARATOR);
  const part = parts.find((candidate) => candidate.name === head);
  if (part === undefined || rest.length === 0) return part;
  return partAt(part.fields ?? part.items?.fields ?? [], rest.join(PATH_SEPARATOR));
}
