interface Fiber {
  readonly type: unknown;
  readonly flags: number;
  readonly child: Fiber | null;
  readonly sibling: Fiber | null;
  readonly actualDuration?: number;
}

interface FiberRoot {
  readonly current: Fiber;
}

interface Hook {
  supportsFiber?: boolean;
  inject?: () => number;
  onCommitFiberRoot?: (id: number, root: FiberRoot, ...rest: unknown[]) => void;
  onCommitFiberUnmount?: () => void;
  onPostCommitFiberRoot?: () => void;
}

export interface CommitStats {
  readonly commits: number;
  readonly milliseconds: number;
}

const PERFORMED_WORK = 1;
const counts = new Map<string, number>();
const previous = new WeakMap<FiberRoot, ReadonlySet<Fiber>>();
let commits = 0;
let milliseconds = 0;

function nameOf(type: unknown): string | undefined {
  if (typeof type !== "function") return undefined;
  const named = type as { readonly displayName?: string; readonly name: string };
  return named.displayName ?? named.name;
}

function record(root: FiberRoot): void {
  commits += 1;
  milliseconds += root.current.actualDuration ?? 0;
  const before = previous.get(root) ?? new Set<Fiber>();
  const now = new Set<Fiber>();
  const stack: Fiber[] = [root.current];
  for (let fiber = stack.pop(); fiber !== undefined; fiber = stack.pop()) {
    now.add(fiber);
    const name = nameOf(fiber.type);
    if (name !== undefined && (fiber.flags & PERFORMED_WORK) !== 0 && !before.has(fiber))
      counts.set(name, (counts.get(name) ?? 0) + 1);
    if (fiber.sibling !== null) stack.push(fiber.sibling);
    if (fiber.child !== null) stack.push(fiber.child);
  }
  previous.set(root, now);
}

const scope = globalThis as { __REACT_DEVTOOLS_GLOBAL_HOOK__?: Hook };
const hook: Hook = (scope.__REACT_DEVTOOLS_GLOBAL_HOOK__ ??= {
  supportsFiber: true,
  inject: () => 1,
  onCommitFiberUnmount: () => undefined,
  onPostCommitFiberRoot: () => undefined,
});
const earlier = hook.onCommitFiberRoot;
hook.onCommitFiberRoot = (id, root, ...rest) => {
  earlier?.(id, root, ...rest);
  record(root);
};

export function renders(component: string): number {
  return counts.get(component) ?? 0;
}

export function resetRenders(): void {
  counts.clear();
  commits = 0;
  milliseconds = 0;
}

export function commitStats(): CommitStats {
  return { commits, milliseconds };
}
