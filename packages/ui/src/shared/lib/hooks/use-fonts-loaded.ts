import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void): () => void {
  document.fonts.addEventListener("loadingdone", onChange);
  return () => document.fonts.removeEventListener("loadingdone", onChange);
}

function loadedFaces(): number {
  return [...document.fonts].filter((face) => face.status === "loaded").length;
}

export function useFontsLoaded(): number {
  return useSyncExternalStore(subscribe, loadedFaces);
}
