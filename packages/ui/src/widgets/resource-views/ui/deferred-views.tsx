import { cn } from "cn";
import { lazy, Suspense } from "react";
import type { ReactElement, ReactNode } from "react";
import type { ChartViewProps } from "./chart-view";
import type { DirectoryViewProps } from "./directory-view";
import type { EventRecordSummaryProps, EventSummaryProps } from "./event-summary";
import type { FeedViewProps } from "./feed-view";
import type { GalleryViewProps } from "./gallery-view";
import type { LookupViewProps } from "./lookup-view";
import type { MapViewProps } from "./map-view";
import type { ScheduleViewProps } from "./schedule-view";
import type { SettingsViewProps } from "./settings-view";
import { VIEW_REGION } from "./view-frame";

const LazyChart = lazy(async () => ({ default: (await import("./chart-view")).ChartView }));
const LazyDirectory = lazy(async () => ({
  default: (await import("./directory-view")).DirectoryView,
}));
const LazyFeed = lazy(async () => ({ default: (await import("./feed-view")).FeedView }));
const LazyEvent = lazy(async () => ({ default: (await import("./event-summary")).EventSummary }));
const LazyRecordEvent = lazy(async () => ({
  default: (await import("./event-summary")).EventRecordSummary,
}));
const LazyGallery = lazy(async () => ({ default: (await import("./gallery-view")).GalleryView }));
const LazyLookup = lazy(async () => ({ default: (await import("./lookup-view")).LookupView }));
const LazyMap = lazy(async () => ({ default: (await import("./map-view")).MapView }));
const LazySchedule = lazy(async () => ({
  default: (await import("./schedule-view")).ScheduleView,
}));
const LazySettings = lazy(async () => ({
  default: (await import("./settings-view")).SettingsView,
}));

function Pending({
  className,
  children,
}: {
  readonly className: string | undefined;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <Suspense fallback={<section aria-busy className={cn(VIEW_REGION, className)} />}>
      {children}
    </Suspense>
  );
}

export function ChartView(props: ChartViewProps): ReactElement | null {
  return (
    <Pending className={props.className}>
      <LazyChart {...props} />
    </Pending>
  );
}

export function DirectoryView(props: DirectoryViewProps): ReactElement | null {
  return (
    <Pending className={props.className}>
      <LazyDirectory {...props} />
    </Pending>
  );
}

export function FeedView(props: FeedViewProps): ReactElement | null {
  return (
    <Pending className={props.className}>
      <LazyFeed {...props} />
    </Pending>
  );
}

export function GalleryView(props: GalleryViewProps): ReactElement | null {
  return (
    <Pending className={props.className}>
      <LazyGallery {...props} />
    </Pending>
  );
}

export function LookupView(props: LookupViewProps): ReactElement | null {
  return (
    <Pending className={props.className}>
      <LazyLookup {...props} />
    </Pending>
  );
}

export function MapView(props: MapViewProps): ReactElement | null {
  return (
    <Pending className={props.className}>
      <LazyMap {...props} />
    </Pending>
  );
}

export function ScheduleView(props: ScheduleViewProps): ReactElement | null {
  return (
    <Pending className={props.className}>
      <LazySchedule {...props} />
    </Pending>
  );
}

export function SettingsView(props: SettingsViewProps): ReactElement | null {
  return (
    <Pending className={props.className}>
      <LazySettings {...props} />
    </Pending>
  );
}

export function EventSummary(props: EventSummaryProps): ReactElement | null {
  return (
    <Suspense fallback={null}>
      <LazyEvent {...props} />
    </Suspense>
  );
}

export function EventRecordSummary(props: EventRecordSummaryProps): ReactElement | null {
  return (
    <Suspense fallback={null}>
      <LazyRecordEvent {...props} />
    </Suspense>
  );
}
