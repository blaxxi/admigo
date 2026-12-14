const QUIET_FRAMES = 4;
const SETTLE_LIMIT_MS = 4000;
const IDLE_WAIT_MS = 100;

let inFlight = 0;

export function tracked(fetcher: typeof fetch): typeof fetch {
  return async (input, init) => {
    inFlight += 1;
    try {
      return await fetcher(input, init);
    } finally {
      inFlight -= 1;
    }
  };
}

function nextIdle(): Promise<void> {
  return new Promise((resolve) => requestIdleCallback(() => resolve(), { timeout: IDLE_WAIT_MS }));
}

function moving(): boolean {
  return document
    .getAnimations()
    .some(
      (animation) =>
        animation.playState === "running" &&
        animation.effect?.getComputedTiming().iterations !== Number.POSITIVE_INFINITY,
    );
}

export async function settled(): Promise<void> {
  let mutations = 0;
  const observer = new MutationObserver(() => {
    mutations += 1;
  });
  observer.observe(document.body, {
    attributes: true,
    characterData: true,
    childList: true,
    subtree: true,
  });
  const deadline = performance.now() + SETTLE_LIMIT_MS;
  try {
    for (let quiet = 0; quiet < QUIET_FRAMES;) {
      if (performance.now() > deadline)
        throw new Error(`The page kept changing for ${SETTLE_LIMIT_MS}ms`);
      const before = mutations;
      await nextIdle();
      quiet = mutations !== before || inFlight > 0 || moving() ? 0 : quiet + 1;
    }
  } finally {
    observer.disconnect();
  }
}

export interface Gate {
  readonly passed: () => Promise<void>;
  readonly open: () => void;
}

export function gate(): Gate {
  let current = Promise.withResolvers<void>();
  return {
    passed: () => current.promise,
    open: () => {
      current.resolve();
      current = Promise.withResolvers<void>();
    },
  };
}
