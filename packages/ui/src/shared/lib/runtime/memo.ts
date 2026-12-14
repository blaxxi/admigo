export function memoByIdentity<A extends object, B extends object, C, R>(
  compute: (first: A, second: B, third: C) => R,
): (first: A, second: B, third: C) => R {
  const cache = new WeakMap<A, WeakMap<B, Map<C, R>>>();
  return (first, second, third) => {
    const bySecond = cache.get(first) ?? new WeakMap<B, Map<C, R>>();
    cache.set(first, bySecond);
    const byThird = bySecond.get(second) ?? new Map<C, R>();
    bySecond.set(second, byThird);
    if (byThird.has(third)) return byThird.get(third) as R;
    const result = compute(first, second, third);
    byThird.set(third, result);
    return result;
  };
}
