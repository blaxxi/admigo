const STRUCTURED = /^(?:application\/(?:[\w.+-]*\+)?json|text\/.*|\*\/\*)(?:;|$)/i;

type Node = Record<string, unknown>;

function isNode(value: unknown): value is Node {
  return typeof value === "object" && value !== null;
}

function children(value: unknown): unknown[] {
  return isNode(value) ? Object.values(value) : [];
}

export default function binaryResponses(document: Node): Node {
  for (const item of children(document.paths))
    for (const operation of children(item))
      for (const response of children(isNode(operation) ? operation.responses : undefined)) {
        const content = isNode(response) && isNode(response.content) ? response.content : {};
        for (const [type, media] of Object.entries(content))
          if (isNode(media) && !STRUCTURED.test(type))
            media.schema = { type: "string", format: "binary" };
      }
  return document;
}
