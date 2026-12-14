import { nameWords } from "@admigo/core/primitives";
import type { FieldDef } from "@admigo/core";
import type { DateFacing } from "@/shared/ui/date";

const AHEAD = /(due|deadline|expir|schedul|plan|eta|until|remind|renew|start|end|valid|next)/;
const BEHIND =
  /(^|_)(created|placed|ordered|occurred|happened|recorded|logged|sent|received|paid|delivered|completed|shipped|joined|born|birth|signed|registered|arrived|last|updated|modified|deleted)(_|$)|ed_(at|on|date)$/;

export function dateFacing(field: FieldDef): DateFacing {
  const name = nameWords(field.name).join("_");
  if (AHEAD.test(name)) return "future";
  return BEHIND.test(name) ? "past" : "future";
}
