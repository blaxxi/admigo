import type { PlainRecord } from "../../src/model/index.js";
import { isRecord } from "../../src/primitives/value.js";
import { presets } from "../../src/openapi/index.js";
import type { RestQueryMapping } from "../../src/openapi/index.js";
import { headerPagination } from "../../src/openapi/header-pagination.js";

export const shapeMapping: RestQueryMapping = {
  ...presets.generic,
  response: {
    itemsPath: "collection.entries",
    itemEnvelope: { key: "data", siblings: [] },
    totalHeader: "X-Total-Count",
    linksHeader: "Link",
  },
};

function object(raw: unknown): PlainRecord {
  if (!isRecord(raw)) throw new Error("Expected a wire object");
  return raw;
}

export function shapeDecode(raw: unknown): PlainRecord {
  const value = object(raw);
  const attributes = { ...object(value["attributes"]) };
  const price = attributes["price"];
  if (typeof price !== "string" || !/^\d+\.\d{2}$/.test(price))
    throw new Error("Expected a decimal price");
  delete attributes["price"];
  return {
    id: `${String(value["market"])}:${String(value["key"])}`,
    ...attributes,
    price_cents: Math.round(Number(price) * 100),
  };
}

export function shapeEncode(record: Readonly<PlainRecord>): PlainRecord {
  const attributes = { ...record };
  const id = attributes["id"];
  const price = attributes["price_cents"];
  delete attributes["id"];
  delete attributes["price_cents"];
  const [market, key] = typeof id === "string" ? id.split(":") : [];
  return {
    ...(id !== undefined && { market, key: Number(key) }),
    attributes: {
      ...attributes,
      ...(price !== undefined && { price: (Number(price) / 100).toFixed(2) }),
    },
  };
}

export function shapeList(body: unknown, headers: Headers) {
  const collection = object(object(body)["collection"]);
  const entries = collection["entries"];
  const included = collection["included"];
  if (!Array.isArray(entries) || !Array.isArray(included))
    throw new Error("Expected collection and sideloads");
  const items = entries.map((entry: unknown) => {
    const raw = object(entry);
    const attributes = object(raw["attributes"]);
    const owner = attributes["owner"];
    if (owner === null || owner === undefined) return raw;
    const reference = object(owner);
    const related: unknown = included.find((candidate: unknown) => {
      const item = object(candidate);
      return item["type"] === reference["type"] && item["id"] === reference["id"];
    });
    if (related === undefined) throw new Error("Missing owner sideload");
    return { ...raw, attributes: { ...attributes, owner: related } };
  });
  return { items, ...headerPagination(headers, shapeMapping) };
}
