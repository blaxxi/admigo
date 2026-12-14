export const Y_AXIS_DEFAULT_TICK_COUNT = 5;

export const Y_AXIS_MIN_TICK_COUNT = 1;

export const Y_AXIS_MAX_TICK_COUNT = 10;

export function resolveYAxisTickCount(numTicks?: number): number {
  if (numTicks == null || !Number.isFinite(numTicks)) {
    return Y_AXIS_DEFAULT_TICK_COUNT;
  }
  const rounded = Math.round(numTicks);
  if (rounded < Y_AXIS_MIN_TICK_COUNT) {
    return Y_AXIS_MIN_TICK_COUNT;
  }
  if (rounded > Y_AXIS_MAX_TICK_COUNT) {
    return Y_AXIS_MAX_TICK_COUNT;
  }
  return rounded;
}

export function integerTicks(ticks: readonly number[], whole: boolean | number): number[] {
  const step = whole === true ? 1 : whole === false ? 0 : whole;
  if (step <= 0) return [...ticks];
  const kept = ticks.filter((tick) => Number.isInteger(tick / step));
  return kept.length >= 2 ? kept : [...ticks];
}
