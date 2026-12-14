import { parse, TYPE } from "@formatjs/icu-messageformat-parser";
import type { MessageFormatElement } from "@formatjs/icu-messageformat-parser";
import { printAST } from "@formatjs/icu-messageformat-parser/printer.js";
import { pseudoLocalizeString } from "pseudo-localization";
import type { MessageTree } from "./messages";

const GROWTH = 1.4;
const PADDING = "~";
const OPEN = "[";
const CLOSE = "]";

function accent(elements: readonly MessageFormatElement[]): MessageFormatElement[] {
  return elements.map((element) => {
    switch (element.type) {
      case TYPE.literal:
        return { ...element, value: pseudoLocalizeString(element.value) };
      case TYPE.plural:
      case TYPE.select:
        return {
          ...element,
          options: Object.fromEntries(
            Object.entries(element.options).map(([key, option]) => [
              key,
              { ...option, value: accent(option.value) },
            ]),
          ),
        };
      case TYPE.tag:
        return { ...element, children: accent(element.children) };
      default:
        return element;
    }
  });
}

function pseudoLocalizeMessage(message: string): string {
  const accented = printAST(accent(parse(message)));
  const padding = Math.max(
    0,
    Math.ceil(message.length * GROWTH) - accented.length - OPEN.length - CLOSE.length,
  );
  return `${OPEN}${accented}${PADDING.repeat(padding)}${CLOSE}`;
}

export function pseudoLocalize(tree: MessageTree): MessageTree {
  return Object.fromEntries(
    Object.entries(tree).map(([key, value]) => [
      key,
      typeof value === "string" ? pseudoLocalizeMessage(value) : pseudoLocalize(value),
    ]),
  );
}
