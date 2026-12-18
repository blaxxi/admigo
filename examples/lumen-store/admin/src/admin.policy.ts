import type { ConfigOverrides } from "@admigo/core";

export const policy = {
    resources: {
        "api-keys": { hiddenFields: [] },
        categories: { hiddenFields: [] },
        customers: { hiddenFields: [] },
        orders: { hiddenFields: [] },
        products: { hiddenFields: [] },
        tags: { hiddenFields: [] },
        users: { hiddenFields: [] },
    },
    operations: {
        "orders.refund": { confirm: { title: "Confirm Refund" } },
        "products.bulkArchive": { confirm: { title: "Confirm Bulk archive" } },
    },
} satisfies ConfigOverrides;
