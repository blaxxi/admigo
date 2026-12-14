const SNAKE_KEY = /^(.+)_id$/;
const CAMEL_KEY = /^([a-z][A-Za-z\d]*)Id$/;

export function foreignKeyPrefix(name: string): string | undefined {
  return SNAKE_KEY.exec(name)?.[1] ?? CAMEL_KEY.exec(name)?.[1];
}

export { resourceFor } from "../primitives/name.js";
