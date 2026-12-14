import {
    Dashboard,
    DashboardRow,
    Funnel,
    Leaderboard,
    Metric,
    Queues,
    RecordList,
} from "@admigo/ui";
import type { ReactElement } from "react";

const ORDER_FLOW = ["pending", "paid", "shipped"] as const;
const WITH_REFUNDS = [{ field: "refunded", op: "gt", value: 0 }] as const;

export function StoreHome(): ReactElement {
    return (
        <Dashboard title="Store" period="90d">
            <DashboardRow title="Today" columns="1.2fr 1fr 1.5fr">
                <Metric resource="orders" metric="sum:total" label="Gross volume" variant="today" />
                <Metric resource="orders" label="Orders" variant="today" />
                <Queues label="Needs attention" />
            </DashboardRow>
            <DashboardRow title="Sales" columns={3} period>
                <Metric resource="orders" metric="sum:total" label="Gross volume" />
                <Metric
                    resource="orders"
                    metric="sum:refunded"
                    label="Refunded"
                    polarity="down-good"
                />
                <Funnel resource="orders" field="status" steps={ORDER_FLOW} label="Order flow" />
            </DashboardRow>
            <DashboardRow columns="minmax(0, 1fr) minmax(0, 1fr)">
                <Leaderboard
                    resource="products"
                    sort="revenue"
                    detail="units_sold"
                    label="Top products"
                />
                <Leaderboard
                    resource="orders"
                    by="customer_id"
                    metric="sum:total"
                    label="Top customers"
                />
            </DashboardRow>
            <DashboardRow columns="minmax(0, 1fr) minmax(0, 1fr)">
                <RecordList resource="orders" label="Latest orders" limit={6} />
                <RecordList
                    resource="orders"
                    variant="feed"
                    filters={WITH_REFUNDS}
                    label="Refunds"
                    limit={6}
                />
            </DashboardRow>
        </Dashboard>
    );
}
