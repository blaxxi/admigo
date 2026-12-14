import type { Faker } from "@faker-js/faker";

declare const faker: Faker;

type Node = Record<string, unknown>;
type Fake = () => unknown;

const FAKES: readonly (readonly [RegExp, Fake])[] = [
  [/^(?:first_?name|given_?name)$/i, () => faker.person.firstName()],
  [/^(?:last_?name|family_?name|surname)$/i, () => faker.person.lastName()],
  [/^(?:user_?name|login|handle|nickname)$/i, () => faker.internet.username()],
  [
    /^(?:name|full_?name|display_?name|contact_?name|author|owner)$/i,
    () => faker.person.fullName(),
  ],
  [/(?:^|_)e?mail$|Email$/, () => faker.internet.email()],
  [/(?:^|_)(?:phone|mobile|tel)(?:_?number)?$|Phone$/, () => faker.phone.number()],
  [/^(?:avatar|photo|picture|image|logo|thumbnail)(?:_?url)?$/i, () => faker.image.url()],
  [/(?:^|_)(?:url|website|homepage|link|href)$|Url$/, () => faker.internet.url()],
  [/^(?:company|company_?name|organization|organisation)$/i, () => faker.company.name()],
  [/^(?:city|town)$/i, () => faker.location.city()],
  [/^country$/i, () => faker.location.country()],
  [/^(?:address|street|street_?address|address_?line_?1)$/i, () => faker.location.streetAddress()],
  [/^(?:zip|zip_?code|post_?code|postal_?code)$/i, () => faker.location.zipCode()],
  [/^(?:currency|currency_?code)$/i, () => faker.finance.currencyCode()],
  [/^(?:title|subject|headline|label)$/i, () => faker.lorem.sentence({ min: 2, max: 5 })],
  [
    /^(?:description|summary|body|notes?|comment|bio|about|message)$/i,
    () => faker.lorem.sentence({ min: 6, max: 14 }),
  ],
  [/^slug$/i, () => faker.lorem.slug()],
  [/(?:_at|At)$/, () => faker.date.recent({ days: 90 }).toISOString()],
  [/(?:^date|_date|Date|_on)$/, () => faker.date.recent({ days: 90 }).toISOString().slice(0, 10)],
];

function isNode(value: unknown): value is Node {
  return typeof value === "object" && value !== null;
}

function plainString(schema: unknown): boolean {
  if (!isNode(schema) || schema.enum !== undefined || schema.const !== undefined) return false;
  if (schema.format !== undefined) return false;
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  return types.includes("string") && types.every((type) => type === "string" || type === "null");
}

function propertyKinds(node: unknown, kinds: Map<string, boolean>): Map<string, boolean> {
  if (Array.isArray(node)) for (const item of node) propertyKinds(item, kinds);
  if (!isNode(node)) return kinds;
  if (isNode(node.properties))
    for (const [name, schema] of Object.entries(node.properties))
      kinds.set(name, (kinds.get(name) ?? true) && plainString(schema));
  for (const value of Object.values(node)) propertyKinds(value, kinds);
  return kinds;
}

function fieldFakes(spec: unknown): Record<string, Fake> {
  const fakes: Record<string, Fake> = {};
  for (const [name, always] of propertyKinds(spec, new Map())) {
    const fake = always ? FAKES.find(([pattern]) => pattern.test(name))?.[1] : undefined;
    if (fake !== undefined) fakes[name] = fake;
  }
  return fakes;
}

export const mockValues = {
  numberMin: 0,
  numberMax: 500,
  fractionDigits: 2,
  properties: fieldFakes,
};
