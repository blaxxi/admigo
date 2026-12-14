import { nameWords } from "@admigo/core/primitives";

const ASSIGNEE = /(^|_)(assignee|assigned(?!_by)|owner|responsible|handler|agent)(_|$)/;

export function snakeName(name: string): string {
  return nameWords(name).join("_");
}

export function isAssigneeName(name: string): boolean {
  return ASSIGNEE.test(snakeName(name));
}
