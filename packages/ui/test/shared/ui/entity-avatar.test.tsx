import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { RecordMark } from "@/entities/resource";
import type { RecordFace } from "@/entities/resource/model/presentation";
import { AvatarFallbackProvider, EntityAvatar, initials } from "@/shared/ui/identity";
import "../../../src/app/styles/styles.css";

const SIZES = [20, 24] as const;
const SHAPES = ["person", "thing"] as const;
const SVG_DATA = /^data:image\/svg\+xml/;
const PHOTO = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const WIDE_NAMES = ["Max Wolfe", "Wanda Mills", "Жанна Шилова", "Rosa Bloom"];
const INITIALS_PX: Readonly<Record<(typeof SIZES)[number], number>> = { 20: 11, 24: 12 };
const LETTERS: Readonly<Record<(typeof SIZES)[number], number>> = { 20: 1, 24: 1 };
const EVERY_SIZE = [16, 20, 24, 28, 32, 40, 48] as const;
const LIGHT_BACKGROUND = 0.6;
const THING_RADIUS: Readonly<Record<(typeof SIZES)[number], string>> = { 20: "4px", 24: "4px" };
const ROUND = "50%";
const INSET = /inset/;
const MARGIN_SHARE = 0.1;
const GLYPH_SNAP_PX = 0.5;
const SMALLEST_SCALE_PX = 11;
const SMALL_WIDE_NAMES = ["Wanda Mills", "Max Wolfe"];
const TOO_WIDE_NAMES = ["Жанна Шилова", "Щукин Олег"];

const RULER_PX = 400;
const RULER_ORIGIN_X = RULER_PX / 2;
const RULER_BASELINE = RULER_PX * 1.25;
const RULER_SIDE = RULER_PX * 2;
const INKED_ALPHA = 128;

function inkOf(element: HTMLElement): { left: number; right: number; top: number; bottom: number } {
  const range = document.createRange();
  range.selectNodeContents(element);
  const line = range.getBoundingClientRect();
  const style = getComputedStyle(element);
  const scale = Number.parseFloat(style.fontSize) / RULER_PX;
  const canvas = document.createElement("canvas");
  canvas.width = RULER_SIDE;
  canvas.height = RULER_SIDE;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (context === null) throw new Error("No canvas.");
  context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const ascent = context.measureText(element.textContent).fontBoundingBoxAscent;
  context.font = `${style.fontWeight} ${String(RULER_PX)}px ${style.fontFamily}`;
  context.fillText(element.textContent, RULER_ORIGIN_X, RULER_BASELINE);
  const { data } = context.getImageData(0, 0, RULER_SIDE, RULER_SIDE);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let index = 3; index < data.length; index += 4) {
    if ((data[index] ?? 0) < INKED_ALPHA) continue;
    const pixel = (index - 3) / 4;
    xs.push(pixel % RULER_SIDE);
    ys.push(Math.floor(pixel / RULER_SIDE));
  }
  const baseline = line.top + ascent;
  return {
    left: line.left + (Math.min(...xs) - RULER_ORIGIN_X) * scale,
    right: line.left + (Math.max(...xs) + 1 - RULER_ORIGIN_X) * scale,
    top: baseline + (Math.min(...ys) - RULER_BASELINE) * scale,
    bottom: baseline + (Math.max(...ys) + 1 - RULER_BASELINE) * scale,
  };
}

function parts(host: Element) {
  const root = host.querySelector<HTMLElement>('[data-slot="avatar"]');
  if (root === null) throw new Error("No avatar.");
  const fallback = host.querySelector<HTMLElement>('[data-slot="avatar-fallback"]');
  return { root, fallback, style: getComputedStyle(root) };
}

describe("entity avatar", () => {
  it("should_take_at_most_the_requested_number_of_initials", () => {
    expect(initials("Max Wolfe")).toBe("MW");
    expect(initials("Max Wolfe", 1)).toBe("M");
    expect(initials("жанна шилова")).toBe("ЖШ");
  });

  it("should_drop_accents_from_initials_so_they_stay_inside_a_small_avatar", () => {
    expect(initials("Élodie Ørsted")).toBe("EØ");
    expect(initials("Ángel Núñez", 1)).toBe("A");
  });

  it("should_skip_abbreviations_and_generation_suffixes_when_taking_initials", () => {
    expect(initials("Prof. Bernard Kassulke II")).toBe("BK");
    expect(initials("Amara Ngozi Okafor")).toBe("AO");
    expect(initials("Mr. Smith")).toBe("S");
  });

  it("should_take_initials_from_words_when_a_name_starts_with_a_number", () => {
    expect(initials("2016 Toyota Corolla", 1)).toBe("T");
    expect(initials("2016 Toyota Corolla")).toBe("TC");
    expect(initials("1999")).toBe("");
  });

  it("should_show_an_icon_instead_of_a_digit_when_a_name_has_no_letters", async () => {
    const screen = await render(<EntityAvatar name="1999" hueKey="k:1999" shape="thing" />);

    const { fallback } = parts(screen.container);
    expect(fallback?.textContent).toBe("");
    expect(fallback?.querySelector("svg")).not.toBeNull();
  });

  it("should_keep_a_small_picture_square_when_the_theme_radius_is_large", async () => {
    document.documentElement.style.setProperty("--admigo-radius", "12px");
    try {
      const screen = await render(
        <EntityAvatar name="Tannhäuser" hueKey="k:t" shape="thing" size={20} />,
      );
      const { style } = parts(screen.container);

      expect(Number.parseFloat(style.borderTopLeftRadius)).toBeLessThanOrEqual(5);
    } finally {
      document.documentElement.style.removeProperty("--admigo-radius");
    }
  });

  it.each(SIZES.flatMap((size) => SHAPES.map((shape) => [size, shape] as const)))(
    "should_fit_initials_inside_the_%s_%s_monogram",
    async (size, shape) => {
      await document.fonts.ready;
      for (const name of WIDE_NAMES) {
        const screen = await render(
          <EntityAvatar name={name} hueKey={`k:${name}`} shape={shape} size={size} />,
        );
        const { root, fallback, style } = parts(screen.container);
        if (fallback === null) throw new Error("No monogram.");
        const range = document.createRange();
        range.selectNodeContents(fallback);
        const box = root.getBoundingClientRect();
        const text = range.getBoundingClientRect();

        expect(box.width).toBe(size);
        expect(box.height).toBe(size);
        expect(Number.parseFloat(getComputedStyle(fallback).fontSize)).toBe(INITIALS_PX[size]);
        expect(getComputedStyle(fallback).fontWeight).toBe("500");
        expect(fallback.textContent).toHaveLength(LETTERS[size]);
        expect(text.width).toBeLessThanOrEqual(box.width);
        expect(style.borderTopLeftRadius).toBe(shape === "person" ? ROUND : THING_RADIUS[size]);
        expect(style.boxShadow).toMatch(INSET);
        expect(screen.container.querySelector("img")).toBeNull();
        await screen.unmount();
      }
    },
  );

  it("should_show_initials_and_no_portrait_when_fallback_is_default", async () => {
    const screen = await render(<EntityAvatar name="Max Wolfe" hueKey="c:7" shape="person" />);

    await expect.element(screen.getByText("M", { exact: true })).toBeInTheDocument();
    expect(screen.container.querySelector("img")).toBeNull();
  });

  it("should_draw_a_portrait_when_fallback_is_illustration", async () => {
    const screen = await render(
      <AvatarFallbackProvider value="illustration">
        <EntityAvatar name="Max Wolfe" hueKey="c:7" shape="person" />
      </AvatarFallbackProvider>,
    );

    await expect
      .poll(() => screen.container.querySelector("img")?.getAttribute("src") ?? "", {
        timeout: 5_000,
      })
      .toMatch(SVG_DATA);
  });

  it("should_draw_an_icon_instead_of_initials_when_fallback_is_icon", async () => {
    const screen = await render(
      <AvatarFallbackProvider value="icon">
        <EntityAvatar name="Max Wolfe" hueKey="c:7" shape="person" />
      </AvatarFallbackProvider>,
    );

    const { fallback } = parts(screen.container);
    expect(fallback?.querySelector("svg")).not.toBeNull();
    expect(fallback?.textContent).toBe("");
  });

  it.each(["initials", "illustration", "icon"] as const)(
    "should_show_the_photo_whatever_the_fallback_when_a_source_exists (%s)",
    async (fallback) => {
      const screen = await render(
        <AvatarFallbackProvider value={fallback}>
          <EntityAvatar name="Max Wolfe" hueKey="c:7" shape="person" src={PHOTO} />
        </AvatarFallbackProvider>,
      );

      await expect
        .poll(() => screen.container.querySelector("img")?.getAttribute("src"))
        .toBe(PHOTO);
    },
  );

  it.each(SMALL_WIDE_NAMES)(
    "should_keep_a_wide_initial_on_the_type_scale_and_inside_a_16px_chip_avatar (%s)",
    async (name) => {
      await document.fonts.ready;
      const screen = await render(
        <EntityAvatar name={name} hueKey="c:1" shape="person" size={16} />,
      );

      const root = screen.container.querySelector<HTMLElement>('[data-slot="avatar"]');
      const fallback = screen.container.querySelector<HTMLElement>('[data-slot="avatar-fallback"]');
      if (root === null || fallback === null) throw new Error("No monogram.");
      const box = root.getBoundingClientRect();
      const ink = inkOf(fallback);
      const radius = box.width / 2;
      const reach = Math.max(
        ...[
          [ink.left, ink.top],
          [ink.right, ink.top],
          [ink.left, ink.bottom],
          [ink.right, ink.bottom],
        ].map(([x = 0, y = 0]) => Math.hypot(x - box.x - radius, y - box.y - radius)),
      );
      expect(box.width).toBe(16);
      expect(root.textContent).toBe(name.charAt(0));
      expect(Number.parseFloat(getComputedStyle(fallback).fontSize)).toBe(SMALLEST_SCALE_PX);
      expect(reach).toBeLessThanOrEqual(radius - box.width * MARGIN_SHARE + GLYPH_SNAP_PX);
    },
  );

  it.each(TOO_WIDE_NAMES)(
    "should_show_the_avatar_icon_when_an_initial_cannot_fit_a_16px_avatar (%s)",
    async (name) => {
      await document.fonts.ready;
      const screen = await render(
        <EntityAvatar name={name} hueKey="c:1" shape="person" size={16} />,
      );

      const root = screen.container.querySelector<HTMLElement>('[data-slot="avatar"]');
      if (root === null) throw new Error("No avatar.");
      expect(root.querySelector("svg")).not.toBeNull();
      expect(root.textContent).toBe("");
    },
  );

  it.each(TOO_WIDE_NAMES)(
    "should_keep_a_wide_initial_when_it_fits_a_20px_avatar (%s)",
    async (name) => {
      await document.fonts.ready;
      const screen = await render(
        <EntityAvatar name={name} hueKey="c:1" shape="person" size={20} />,
      );

      const root = screen.container.querySelector<HTMLElement>('[data-slot="avatar"]');
      if (root === null) throw new Error("No avatar.");
      expect(root.querySelector("svg")).toBeNull();
      expect(root.textContent).toBe(name.charAt(0));
    },
  );

  it("should_show_the_same_initials_at_every_size_so_a_record_reads_alike_everywhere", async () => {
    const screen = await render(
      <>
        {EVERY_SIZE.map((size) => (
          <EntityAvatar key={size} name="Clara Soler" hueKey="c:2" shape="person" size={size} />
        ))}
      </>,
    );

    const letters = [...screen.container.querySelectorAll('[data-slot="avatar-fallback"]')].map(
      (node) => node.textContent,
    );
    expect(new Set(letters)).toEqual(new Set(["C"]));
  });

  it("should_keep_a_drawn_portrait_on_a_light_disc_when_the_theme_is_dark", async () => {
    document.documentElement.classList.add("dark");
    try {
      const screen = await render(
        <AvatarFallbackProvider value="illustration">
          <EntityAvatar name="Max Wolfe" hueKey="c:7" shape="person" size={28} />
        </AvatarFallbackProvider>,
      );
      await expect
        .poll(() => screen.container.querySelector("img")?.getAttribute("src") ?? "", {
          timeout: 5_000,
        })
        .toMatch(SVG_DATA);

      const { root } = parts(screen.container);
      expect(lightness(getComputedStyle(root).backgroundColor)).toBeGreaterThan(LIGHT_BACKGROUND);
    } finally {
      document.documentElement.classList.remove("dark");
    }
  });
});

function lightness(color: string): number {
  const probe = document.createElement("canvas").getContext("2d");
  if (probe === null) throw new Error("No canvas.");
  probe.fillStyle = color;
  probe.fillRect(0, 0, 1, 1);
  const [red = 0, green = 0, blue = 0] = probe.getImageData(0, 0, 1, 1).data;
  return (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
}

function personFace(pictured: boolean): RecordFace {
  return {
    id: 7,
    title: "Max Wolfe",
    email: "max@example.com",
    image: undefined,
    pictured,
    hueKey: "people:7",
    color: undefined,
    shape: "person",
    mark: "avatar",
  };
}

describe("record avatar fallback", () => {
  it("should_draw_a_portrait_for_a_person_whose_resource_holds_pictures", async () => {
    const screen = await render(
      <AvatarFallbackProvider value="illustration">
        <RecordMark face={personFace(true)} />
      </AvatarFallbackProvider>,
    );

    await expect
      .poll(() => screen.container.querySelector("img")?.getAttribute("src") ?? "", {
        timeout: 5_000,
      })
      .toMatch(SVG_DATA);
  });

  it("should_show_initials_for_a_person_record_that_has_no_picture_of_its_own", async () => {
    const screen = await render(
      <AvatarFallbackProvider value="illustration">
        <span data-testid="pictured">
          <RecordMark face={personFace(true)} />
        </span>
        <span data-testid="unpictured">
          <RecordMark face={personFace(false)} />
        </span>
      </AvatarFallbackProvider>,
    );
    const pictured = screen.getByTestId("pictured").element();
    const unpictured = screen.getByTestId("unpictured").element();
    await expect
      .poll(() => pictured.querySelector("img")?.getAttribute("src") ?? "", { timeout: 5_000 })
      .toMatch(SVG_DATA);

    expect(unpictured.querySelector("img")).toBeNull();
    expect(parts(unpictured).fallback?.textContent).toBe("M");
  });
});
