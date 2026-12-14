import { AdminError } from "@admigo/core";

export const POPUP_NAME = "admigo-sign-in";
const SIGN_IN_MESSAGE = "admigo:sign-in";
const CLOSED_POLL_MS = 500;
const POPUP_FEATURES = "popup,width=480,height=640";

interface MessageTarget {
  postMessage(message: unknown, targetOrigin: string): void;
}

export interface PopupWindow {
  readonly closed: boolean;
}

function isMessageTarget(value: unknown): value is MessageTarget {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof Reflect.get(value, "postMessage") === "function"
  );
}

function callbackUrl(data: unknown): string | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const type: unknown = Reflect.get(data, "type");
  const url: unknown = Reflect.get(data, "url");
  return type === SIGN_IN_MESSAGE && typeof url === "string" ? url : undefined;
}

export function openSignInPopup(url: string): PopupWindow | null {
  return window.open(url, POPUP_NAME, POPUP_FEATURES);
}

export function handOffToOpener(url: string): boolean {
  const opener: unknown = window.opener;
  if (window.name !== POPUP_NAME || !isMessageTarget(opener)) return false;
  opener.postMessage({ type: SIGN_IN_MESSAGE, url }, location.origin);
  window.close();
  return true;
}

export function awaitPopupCallback(popup: PopupWindow): Promise<string> {
  return new Promise((resolve, reject) => {
    const timer = window.setInterval(() => {
      if (!popup.closed) return;
      stop();
      reject(
        new AdminError("unauthorized", "The sign-in window was closed", { delivery: "notSent" }),
      );
    }, CLOSED_POLL_MS);
    function onMessage(event: MessageEvent): void {
      const url = event.origin === location.origin ? callbackUrl(event.data) : undefined;
      if (url === undefined) return;
      stop();
      resolve(url);
    }
    function stop(): void {
      window.clearInterval(timer);
      window.removeEventListener("message", onMessage);
    }
    window.addEventListener("message", onMessage);
  });
}
