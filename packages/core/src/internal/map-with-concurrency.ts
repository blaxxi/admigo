import pLimit from "p-limit";

export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  task: (item: T) => Promise<R>,
): Promise<R[]> {
  const limit = pLimit({ concurrency, rejectOnClear: true });
  let failure: { readonly error: unknown } | undefined;

  async function run(item: T): Promise<R> {
    try {
      return await task(item);
    } catch (error) {
      failure ??= { error };
      limit.clearQueue();
      throw error;
    }
  }

  const outcomes = await Promise.allSettled(items.map((item) => limit(run, item)));
  if (failure !== undefined) throw failure.error;
  return outcomes.flatMap((outcome) => (outcome.status === "fulfilled" ? [outcome.value] : []));
}
