import { describe, expect, it } from "vitest";
import { useAdmin } from "../../../src/shared/api";
import { ChipsCell } from "../../../src/entities/resource/ui/cells/chips-cell";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const NARROW_PX = 190;
const TAGS = [
  { id: 1, name: "Customer onboarding" },
  { id: 2, name: "Design" },
  { id: 3, name: "Accessibility" },
];
const PAIR = [
  { id: 1, name: "Customer onboarding" },
  { id: 2, name: "Design" },
];

function Probe({ tags = TAGS }: { readonly tags?: readonly object[] }) {
  const def = useAdmin().resources.find((resource) => resource.def.name === "products")?.def;
  const field = def?.fields.find((candidate) => candidate.name === "tags");
  if (def === undefined || field === undefined) return null;
  return (
    <div data-testid="frame" style={{ inlineSize: NARROW_PX }}>
      <ChipsCell def={def} field={field} value={tags} />
    </div>
  );
}

function shownChips(): readonly HTMLElement[] {
  const frame = document.querySelector('[data-testid="frame"]')?.getBoundingClientRect();
  if (frame === undefined) return [];
  return [...document.querySelectorAll<HTMLElement>('[data-slot="tag"]')].filter((chip) => {
    const box = chip.getBoundingClientRect();
    return (
      chip.checkVisibility({ visibilityProperty: true }) &&
      box.top >= frame.top &&
      box.bottom <= frame.bottom &&
      box.right <= frame.right
    );
  });
}

describe("chips cell", () => {
  it("should_show_the_first_chips_whole_and_count_the_rest", async () => {
    await renderWithProviders(<Probe />);
    await expect.poll(() => shownChips().length).toBe(PAIR.length);

    await expect
      .poll(() =>
        shownChips().every((chip) => {
          const label = chip.querySelector<HTMLElement>(".truncate");
          return label !== null && label.scrollWidth <= label.clientWidth;
        }),
      )
      .toBe(true);
    await expect
      .poll(() => document.querySelector('[data-slot="more-items"] .sr-only')?.textContent)
      .toBe(`+${String(TAGS.length - PAIR.length)}`);
  });

  it("should_wrap_the_second_chip_onto_a_line_rather_than_squeeze_or_hide_it", async () => {
    await renderWithProviders(<Probe tags={PAIR} />);
    await expect.poll(() => shownChips().length).toBe(PAIR.length);

    const [first, second] = shownChips();
    expect(second?.getBoundingClientRect().top).toBeGreaterThan(
      first?.getBoundingClientRect().bottom ?? Infinity,
    );
    expect(
      shownChips().every((chip) => {
        const label = chip.querySelector<HTMLElement>(".truncate");
        return label !== null && label.scrollWidth <= label.clientWidth;
      }),
    ).toBe(true);
  });
});
