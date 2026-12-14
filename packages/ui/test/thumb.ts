const SUBPIXEL = 1;

export function thumbCovers(item: Element): boolean {
  const thumb = item.parentElement?.querySelector(':scope > [data-slot="segment-thumb"]');
  if (thumb === null || thumb === undefined || thumb.hasAttribute("hidden")) return false;
  const box = thumb.getBoundingClientRect();
  const target = item.getBoundingClientRect();
  return (
    Math.abs(box.left - target.left) < SUBPIXEL &&
    Math.abs(box.top - target.top) < SUBPIXEL &&
    Math.abs(box.width - target.width) < SUBPIXEL &&
    Math.abs(box.height - target.height) < SUBPIXEL
  );
}
