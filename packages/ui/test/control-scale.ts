export function controlHeight(): number {
  return Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue("--control-h"),
  );
}

export function heightOf(element: Element): number {
  return element.getBoundingClientRect().height;
}
