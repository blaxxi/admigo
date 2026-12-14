const HEADER_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const FORBIDDEN_VALUE_CHARACTER = /[\r\n\0]/;
const ABOVE_LATIN1 = /[\u0100-\u{10ffff}]/u;

export function isHeaderName(name: string): boolean {
  return HEADER_NAME.test(name);
}

export function hasForbiddenValueCharacter(value: string): boolean {
  return FORBIDDEN_VALUE_CHARACTER.test(value);
}

export function isByteString(value: string): boolean {
  return !ABOVE_LATIN1.test(value);
}
