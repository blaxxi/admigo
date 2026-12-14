import type { FieldDef } from "../../model/index.js";
import { optionDependencies } from "./option-dependency.js";

export interface ReactiveEdge {
  readonly from: string;
  readonly to: string;
  readonly owner: string;
  readonly declaration: "computeOn" | "options.dependsOn";
}

export interface ReactiveCycle {
  readonly nodes: readonly string[];
  readonly closingEdge: ReactiveEdge;
}

function fieldEdges(field: FieldDef): ReactiveEdge[] {
  const edges: ReactiveEdge[] = [];
  const { computeOn, options } = field;
  for (const from of computeOn?.dependsOn ?? []) {
    for (const to of computeOn?.sets ?? []) {
      edges.push({ from, to, owner: field.name, declaration: "computeOn" });
    }
  }
  for (const dependency of options === undefined ? [] : optionDependencies(options)) {
    edges.push({
      from: dependency.field,
      to: field.name,
      owner: field.name,
      declaration: "options.dependsOn",
    });
  }
  return edges;
}

export function reactiveEdges(fields: readonly FieldDef[]): ReactiveEdge[] {
  const known = new Set(fields.map((f) => f.name));
  return fields.flatMap(fieldEdges).filter((edge) => known.has(edge.from) && known.has(edge.to));
}

type Adjacency = ReadonlyMap<string, ReadonlyMap<string, ReactiveEdge>>;

function buildAdjacency(edges: readonly ReactiveEdge[]): Adjacency {
  const adjacency = new Map<string, Map<string, ReactiveEdge>>();
  for (const edge of edges) {
    const targets = adjacency.get(edge.from) ?? new Map<string, ReactiveEdge>();
    if (!targets.has(edge.to)) targets.set(edge.to, edge);
    adjacency.set(edge.from, targets);
  }
  return adjacency;
}

function componentIndex(edges: readonly ReactiveEdge[]): ReadonlyMap<string, number> {
  const adjacency = buildAdjacency(edges);
  const order = new Map<string, number>();
  const lowLink = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const component = new Map<string, number>();
  let componentCount = 0;

  const visit = (node: string): void => {
    order.set(node, order.size);
    lowLink.set(node, order.get(node) ?? 0);
    stack.push(node);
    onStack.add(node);
    for (const next of adjacency.get(node)?.keys() ?? []) {
      if (!order.has(next)) {
        visit(next);
        lowLink.set(node, Math.min(lowLink.get(node) ?? 0, lowLink.get(next) ?? 0));
      } else if (onStack.has(next)) {
        lowLink.set(node, Math.min(lowLink.get(node) ?? 0, order.get(next) ?? 0));
      }
    }
    if (lowLink.get(node) !== order.get(node)) return;
    for (let member = stack.pop(); member !== undefined; member = stack.pop()) {
      onStack.delete(member);
      component.set(member, componentCount);
      if (member === node) break;
    }
    componentCount += 1;
  };

  for (const node of adjacency.keys()) {
    if (!order.has(node)) visit(node);
  }
  for (const edge of edges) {
    if (!component.has(edge.to)) visit(edge.to);
  }
  return component;
}

function withinComponents(edges: readonly ReactiveEdge[]): ReactiveEdge[] {
  const component = componentIndex(edges);
  return edges.filter((edge) => component.get(edge.from) === component.get(edge.to));
}

function sortedTargets(adjacency: Adjacency, node: string): string[] {
  return [...(adjacency.get(node)?.keys() ?? [])].sort();
}

function shortestCycleThrough(start: string, adjacency: Adjacency): ReactiveCycle | undefined {
  const parent = new Map<string, string>();
  const queue: string[] = [start];
  for (let head = 0; head < queue.length; head += 1) {
    const node = queue[head] ?? start;
    for (const next of sortedTargets(adjacency, node)) {
      if (next === start) return buildCycle(start, node, parent, adjacency);
      if (parent.has(next)) continue;
      parent.set(next, node);
      queue.push(next);
    }
  }
  return undefined;
}

function buildCycle(
  start: string,
  last: string,
  parent: ReadonlyMap<string, string>,
  adjacency: Adjacency,
): ReactiveCycle | undefined {
  const nodes = [start];
  for (let node = last; node !== start; node = parent.get(node) ?? start) {
    nodes.splice(1, 0, node);
  }
  nodes.push(start);
  const closingEdge = adjacency.get(start)?.get(nodes[1] ?? start);
  return closingEdge && { nodes, closingEdge };
}

function componentStarts(edges: readonly ReactiveEdge[]): string[] {
  const component = componentIndex(edges);
  const smallest = new Map<number, string>();
  for (const { from } of edges) {
    const id = component.get(from) ?? 0;
    const current = smallest.get(id);
    if (current === undefined || from < current) smallest.set(id, from);
  }
  return [...smallest.values()].sort();
}

export function findReactiveCycles(edges: readonly ReactiveEdge[]): ReactiveCycle[] {
  const intraComponentEdges = withinComponents(edges);
  const adjacency = buildAdjacency(intraComponentEdges);
  return componentStarts(intraComponentEdges).flatMap((start) => {
    const cycle = shortestCycleThrough(start, adjacency);
    return cycle ? [cycle] : [];
  });
}
