import type { AdmigoAppProps } from "@admigo/ui";
import { StoreHome } from "./home";
import { Layout } from "./layout";
import { marks } from "./marks";
import { pricesPage } from "./prices";
import { rating } from "./rating";
import { statuses } from "./statuses";

export const ROLE_LABELS: Readonly<Record<string, string>> = {
    admin: "Admin",
    manager: "Manager",
    support: "Support",
};

export const settings = {
    brand: { name: "Lumen Store" },
    layout: Layout,
    display: {
        statuses,
        marks,
        attention: { orders: "pending" },
        fields: {
            orders: {
                status: {
                    timeline: {
                        steps: ["pending", "paid", "shipped"],
                        fallbacks: { pending: "placed_on" },
                    },
                },
            },
        },
    },
    kinds: [rating],
    home: StoreHome,
    pages: [pricesPage],
    document: { suffix: true },
    i18n: {
        overrides: {
            en: {
                app: {
                    resources: {
                        orders: { label_one: "Order" },
                        products: { label_one: "Product" },
                        customers: { label_one: "Customer" },
                        categories: { label_one: "Category" },
                        tags: { label_one: "Tag" },
                        "api-keys": { label_one: "API key" },
                    },
                },
            },
        },
    },
} satisfies Omit<AdmigoAppProps, "admin">;
