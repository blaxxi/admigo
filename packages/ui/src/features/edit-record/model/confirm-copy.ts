import type { ActionDef } from "@admigo/core";

const DEFAULT_TITLE_KEY = "actions.confirm.title";

export function ownConfirm(confirm: ActionDef["confirm"]): ActionDef["confirm"] {
  return confirm?.titleTranslation?.key === DEFAULT_TITLE_KEY ? undefined : confirm;
}
