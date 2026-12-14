export function spokenText(element: Element): string {
  const copy = element.cloneNode(true);
  if (!(copy instanceof Element)) return "";
  copy.querySelectorAll('[aria-hidden="true"], [aria-hidden=""]').forEach((node) => node.remove());
  return copy.textContent?.trim() ?? "";
}
