import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";
import { useHotkey } from "@tanstack/react-hotkeys";
import { useState } from "react";
import type { ReactElement } from "react";
import { storedSetting } from "@/shared/lib";

const TOGGLE = "Mod+Shift+D";
const PARAM = "devtools";
const ON = "on";
const OFF = "off";
const flag = storedSetting<typeof ON | typeof OFF>("admigo.devtools", [ON, OFF]);

function enabledAtStart(): boolean {
  if (new URLSearchParams(window.location.search).get(PARAM) === "1") flag.write(ON);
  return flag.read() === ON;
}

export function Devtools(): ReactElement | null {
  const [enabled, setEnabled] = useState(enabledAtStart);
  useHotkey(TOGGLE, () => {
    flag.write(enabled ? OFF : ON);
    setEnabled(!enabled);
  });
  if (!enabled) return null;
  return (
    <div data-slot="devtools">
      <ReactQueryDevtools buttonPosition="bottom-left" />
      <TanStackRouterDevtools position="bottom-right" />
    </div>
  );
}
