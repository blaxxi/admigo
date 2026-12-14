export const ROUTE_PATHS = {
  home: "/",
  list: "/$resource",
  create: "/$resource/new",
  record: "/$resource/$id",
  edit: "/$resource/$id/edit",
  signIn: "/sign-in",
  signInCallback: "/sign-in/callback",
} as const;

export const REDIRECT_PARAM = "redirect";

export const PEEK_PARAM = "peek";
export const PEEK_OF_PARAM = "peekOf";
export const EDIT_PARAM = "edit";
export const EDIT_OF_PARAM = "editOf";
export const CREATE_PARAM = "create";
export const TAB_PARAM = "tab";
export const ACTION_PARAM = "action";
export const ITEM_PARAM = "item";
export const BOARD_PARAM = "board";
export const VIEW_PARAM = "view";
export const LAYOUT_KEYS = {
  table: ["G", "T"],
  board: ["G", "B"],
  gallery: ["G", "I"],
  calendar: ["G", "C"],
  timeline: ["G", "L"],
  map: ["G", "M"],
  feed: ["G", "F"],
  directory: ["G", "P"],
  lookup: ["G", "K"],
  chart: ["G", "H"],
  settings: ["G", "E"],
} as const;
export const UI_PARAMS: readonly string[] = [
  PEEK_PARAM,
  PEEK_OF_PARAM,
  EDIT_PARAM,
  EDIT_OF_PARAM,
  CREATE_PARAM,
  BOARD_PARAM,
  VIEW_PARAM,
];
export const DUPLICATE_PARAM = "from";
