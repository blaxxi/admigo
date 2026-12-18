import { createQuery, defineConfig } from "@admigo/core";
import { presets } from "@admigo/core/openapi";
import type { RestAdapterOptions, RestQueryMapping } from "@admigo/core/openapi";

const PER_PAGE = 50;
const mapping: RestQueryMapping = {
    ...presets.laravel,
    filter: {
        ...presets.laravel.filter,
        param: "filter[{field}][{op}]",
        ops: { eq: "", in: "", gt: "gt", hasAny: "in" },
        opStyle: "param-template",
    },
};
const newestFirst = { sort: [{ field: "placed_on", dir: "desc" }] } as const;
const page = { kind: "offset", page: 1, perPage: PER_PAGE } as const;
const orderColumns = [
    "id",
    "customer",
    "status",
    "total",
    "payment",
    "payment.due_on",
    "placed_on",
];
const productColumns = ["name", "status", "price", "rating", "revenue", "tags", "units_sold"];
const required = { nullable: false, readOnly: false, required: true } as const;
const payment = {
    union: {
        discriminator: "method",
        variants: [
            {
                value: "card",
                label: "Card",
                fields: [
                    {
                        ...required,
                        name: "brand",
                        type: "enum",
                        label: "Brand",
                        enumValues: ["visa", "mastercard", "amex"],
                        enumLabels: { visa: "Visa", mastercard: "Mastercard", amex: "Amex" },
                    },
                    {
                        ...required,
                        name: "last4",
                        type: "string",
                        label: "Last four digits",
                        constraints: { pattern: "^\\d{4}$" },
                    },
                ],
            },
            {
                value: "invoice",
                label: "Invoice",
                fields: [
                    { ...required, name: "number", type: "string", label: "Number" },
                    { ...required, name: "due_on", type: "date", label: "Due" },
                ],
            },
        ],
    },
} as const;

function ordersWith(status: string) {
    return createQuery({
        ...newestFirst,
        page,
        filters: [{ field: "status", op: "eq", value: status }],
    });
}

export const restOptions = {
    mapping,
    validateOnly: "precognition",
} as const satisfies RestAdapterOptions;

export const overrides = defineConfig({
    order: ["orders", "products", "customers", "categories"],
    resources: {
        orders: {
            fields: {
                id: { label: "Order" },
                customer_id: { label: "Customer" },
                total: { type: "money" },
                refunded: { type: "money" },
                placed_on: { label: "Placed" },
                status: {
                    enumLabels: {
                        pending: "Pending",
                        paid: "Paid",
                        shipped: "Shipped",
                        refunded: "Refunded",
                        cancelled: "Canceled",
                    },
                },
                lines: { label: "Items" },
                refunds: {
                    items: {
                        name: "refund",
                        type: "object",
                        label: "Refund",
                        nullable: false,
                        readOnly: false,
                        required: false,
                        fields: [
                            {
                                name: "id",
                                type: "integer",
                                label: "Refund",
                                nullable: false,
                                readOnly: true,
                                required: false,
                            },
                            {
                                name: "amount",
                                type: "money",
                                label: "Amount",
                                nullable: false,
                                readOnly: false,
                                required: true,
                            },
                            {
                                name: "reason",
                                type: "string",
                                label: "Reason",
                                nullable: false,
                                readOnly: false,
                                required: true,
                            },
                            {
                                name: "created_at",
                                type: "datetime",
                                label: "Refunded",
                                nullable: false,
                                readOnly: true,
                                required: false,
                            },
                        ],
                    },
                },
                created_at: { label: "Created" },
                updated_at: { label: "Updated" },
                payment,
            },
            views: [
                {
                    id: "all",
                    resource: "orders",
                    name: "All",
                    scope: "global",
                    isDefault: true,
                    columns: orderColumns,
                    query: createQuery({ ...newestFirst, page }),
                },
                {
                    id: "pending",
                    resource: "orders",
                    name: "Pending",
                    scope: "global",
                    columns: orderColumns,
                    query: ordersWith("pending"),
                },
                {
                    id: "to-ship",
                    resource: "orders",
                    name: "To ship",
                    scope: "global",
                    columns: orderColumns,
                    query: ordersWith("paid"),
                },
                {
                    id: "refunds",
                    resource: "orders",
                    name: "Refunds",
                    scope: "global",
                    columns: [
                        "id",
                        "customer",
                        "status",
                        "refunded",
                        "total",
                        "payment",
                        "placed_on",
                    ],
                    query: createQuery({
                        page,
                        filters: [{ field: "refunded", op: "gt", value: 0 }],
                        sort: [{ field: "refunded", dir: "desc" }],
                    }),
                },
            ],
        },
        products: {
            fields: {
                id: { label: "ID", readOnly: true },
                category_id: { label: "Category" },
                price: { type: "money" },
                revenue: { type: "money", label: "Revenue" },
                units_sold: { label: "Units sold" },
                rating: { format: "rating" },
                image_url: { type: "image", readOnly: true },
                created_at: { label: "Created", readOnly: true },
                updated_at: { label: "Updated", readOnly: true },
            },
            globalSearch: { title: "name" },
            hiddenFields: ["meta", "display_name"],
            validation: { rules: { kind: "record", path: "meta.rules", format: "fields" } },
            views: [
                {
                    id: "all",
                    resource: "products",
                    name: "All",
                    scope: "global",
                    isDefault: true,
                    columns: productColumns,
                    query: createQuery({ page }),
                },
            ],
        },
        customers: {
            fields: {
                id: { label: "ID", readOnly: true },
                created_at: { label: "Created", readOnly: true },
                updated_at: { label: "Updated", readOnly: true },
                email: {
                    type: "email",
                    check: { operationId: "customers.checkEmail", idParam: "except" },
                },
            },
            globalSearch: { title: "name", subtitle: "email" },
            hiddenFields: ["phone"],
            views: [
                {
                    id: "all",
                    resource: "customers",
                    name: "All",
                    scope: "global",
                    isDefault: true,
                    query: createQuery({ page }),
                },
            ],
        },
        "api-keys": {
            fields: {
                id: { label: "ID", readOnly: true },
                last4: { label: "Ends with", readOnly: true },
                created_at: { label: "Created", readOnly: true },
            },
        },
        categories: {
            fields: {
                id: { label: "ID" },
                parent_id: {
                    label: "Parent",
                    type: "relation",
                    relation: { resource: "categories", kind: "belongsTo" },
                },
            },
            globalSearch: { title: "name" },
            views: [
                {
                    id: "all",
                    resource: "categories",
                    name: "All",
                    scope: "global",
                    isDefault: true,
                    query: createQuery({ page }),
                },
            ],
        },
    },
    operations: {
        "products.bulkArchive": { label: "Archive" },
        "orders.refund": {
            visibleWhen: { field: "status", op: "in", value: ["paid", "shipped"] },
            validation: {
                rules: {
                    kind: "operation",
                    operationId: "orders.refundRules",
                    format: "jsonSchema",
                    path: "data",
                },
            },
        },
    },
});

export const installation = {
    version: 1,
    source: {
        kind: "openapi",
        input: "packages/core/test/fixtures/lumen-store.openapi.json",
        baseUrl: "http://localhost:8080/api",
    },
    directory: "examples/lumen-store/admin",
    audience: "Lumen Store staff managing orders, products and customers",
    auth: "cookie",
    tenancy: "Use the backend's current tenant and authorization rules",
    sensitiveFields: ["password", "password_hash", "token", "secret", "api_key"],
    dangerousActions: "confirm",
    environment: "development",
    liveRead: false,
    defaults: {
        url: "http://localhost:5173",
        deploy: "Static hosting with the existing auth domain",
        languages: ["en"],
        currency: "USD",
        timezone: "UTC",
        look: "switch",
        favicons: "off",
        resources: ["api-keys", "categories", "customers", "orders", "products", "tags", "users"],
        dataSize: "Server pagination; 25 rows per page",
    },
    starHintShown: false,
    workspace: "member",
};
