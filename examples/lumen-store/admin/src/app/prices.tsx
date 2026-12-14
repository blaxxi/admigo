import { SettingsView } from "@admigo/ui";
import type { AdmigoPage } from "@admigo/ui";

const PRICE_FIELDS = ["price"] as const;

export const pricesPage = {
    path: "/prices",
    label: "Prices",
    element: (
        <SettingsView
            resource="products"
            scope={{ field: "status", default: "active" }}
            fields={PRICE_FIELDS}
        />
    ),
} satisfies AdmigoPage;
