import { act as reactAct } from "react";

export async function act(callback: () => void | Promise<void>): Promise<void> {
  const environment = globalThis as typeof globalThis & {
    IS_REACT_ACT_ENVIRONMENT?: boolean;
  };
  const previous = environment.IS_REACT_ACT_ENVIRONMENT;
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  try {
    await reactAct(callback);
  } finally {
    environment.IS_REACT_ACT_ENVIRONMENT = previous;
  }
}
