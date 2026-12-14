import type { AdmigoAppProps } from "@admigo/ui";

type Statuses = NonNullable<NonNullable<AdmigoAppProps["display"]>["statuses"]>;

export const statuses = {
    "orders.status": {
        pending: { glyph: "dashed", hue: "amber" },
        paid: { glyph: "half", hue: "blue" },
        shipped: { glyph: "check", hue: "green" },
        refunded: { glyph: "reverted", hue: "violet" },
        cancelled: { glyph: "slashed", hue: "neutral" },
    },
    "products.status": {
        draft: { glyph: "dashed", hue: "neutral" },
        active: { glyph: "filled", hue: "green" },
        archived: { glyph: "boxed", hue: "neutral" },
    },
} as const satisfies Statuses;
