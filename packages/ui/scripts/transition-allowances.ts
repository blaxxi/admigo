import type { Allowance } from "./transition-audit";

const COLLAPSE = "The sidebar collapse animates its width by design; the panel beside it reflows.";
const FILL = "A progress fill reports a measured share; its width is the value being shown.";

export const TRANSITION_ALLOWANCES: readonly Allowance[] = [
  {
    file: "shared/ui/blocks/disclosure.tsx",
    kind: "layout",
    contains: "transition-[height]",
    reason: "A disclosure opens to the measured height of its content; the page below follows.",
  },
  {
    file: "shared/ui/shadcn/sidebar.tsx",
    kind: "layout",
    contains: "transition-[width]",
    reason: COLLAPSE,
  },
  {
    file: "shared/ui/shadcn/sidebar.tsx",
    kind: "layout",
    contains: "transition-[left,right,width]",
    reason: COLLAPSE,
  },
  {
    file: "widgets/app-shell/ui/icon-rail.tsx",
    kind: "layout",
    contains: "transition-[width]",
    reason: "The section panel beside the icon rail collapses like the sidebar.",
  },
  {
    file: "shared/ui/shadcn/navigation-menu.tsx",
    kind: "layout",
    contains: "width,height",
    reason: "The menu popup morphs between sections of different sizes by design.",
  },
  {
    file: "shared/ui/shadcn/navigation-menu.tsx",
    kind: "layout",
    contains: "transition-[top,left,right,bottom]",
    reason: "The menu popup glides to the trigger of the next section by design.",
  },
  { file: "shared/ui/shadcn/progress.tsx", kind: "layout", contains: "width", reason: FILL },
  {
    file: "widgets/resource-table/ui/list-toolbar.tsx",
    kind: "layout",
    contains: "width",
    reason: "The search field grows on focus so it can stay a compact icon at rest.",
  },
];
