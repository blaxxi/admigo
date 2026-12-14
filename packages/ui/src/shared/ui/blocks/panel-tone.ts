export type PanelTone = "attention" | "danger" | "positive";

export const PANEL_TONES: Readonly<Record<PanelTone, { frame: string; icon: string }>> = {
  attention: {
    frame: "rounded-lg border border-warning/30 bg-warning/4 p-3",
    icon: "text-warning",
  },
  danger: {
    frame: "rounded-lg border border-destructive/30 bg-destructive/4 p-3",
    icon: "text-destructive",
  },
  positive: { frame: "rounded-lg border border-success/30 bg-success/4 p-3", icon: "text-success" },
};
