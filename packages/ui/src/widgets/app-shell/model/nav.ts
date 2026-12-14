import { LETTER_KEYS } from "@tanstack/react-hotkeys";
import type { LetterKey } from "@tanstack/react-hotkeys";
import type { AdminResource, SavedView } from "@admigo/core";
import { LAYOUT_KEYS } from "@/shared/config";

export interface NavView {
  readonly resource: AdminResource;
  readonly view: SavedView;
  readonly key: string;
}

export function resourceViews(resource: AdminResource): readonly NavView[] {
  return (resource.def.views ?? [])
    .filter((view) => view.isDefault !== true && view.scope === "global")
    .map((view) => ({ resource, view, key: `${resource.def.name}.${view.id}` }));
}

const GO: LetterKey = "G";
const MARKS = /\p{M}/gu;

export type NavKeys = readonly [LetterKey, LetterKey];

const LETTERS: ReadonlySet<string> = LETTER_KEYS;

function isLetter(value: string): value is LetterKey {
  return LETTERS.has(value);
}

function letters(name: string): readonly LetterKey[] {
  return Array.from(name.normalize("NFD").replace(MARKS, "").toUpperCase()).filter(isLetter);
}

export function navKeys(names: readonly string[]): readonly (NavKeys | undefined)[] {
  const taken = new Set<LetterKey>([GO, LAYOUT_KEYS.table[1], LAYOUT_KEYS.board[1]]);
  return names.map((name) => {
    const letter = letters(name).find((candidate) => !taken.has(candidate));
    if (letter === undefined) return undefined;
    taken.add(letter);
    return [GO, letter];
  });
}
