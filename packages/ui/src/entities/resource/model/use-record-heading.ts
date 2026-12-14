import type { ResourceDef } from "@admigo/core";
import { recordSettings, useSettings } from "@/shared/config";
import { useRecordNameState } from "./use-record-name";
import type { RecordNameState } from "./use-record-name";
import { useTemplate } from "./use-template";

type Row = Readonly<Record<string, unknown>>;

export function useRecordHeading(
  def: ResourceDef | undefined,
  record: Row | undefined,
): RecordNameState {
  const { records } = useSettings();
  const fill = useTemplate();
  const named = useRecordNameState(def, record);
  const own = def === undefined ? undefined : recordSettings(records, def.name).title;
  const titled =
    record === undefined || own === undefined
      ? undefined
      : typeof own === "string"
        ? fill(own, record, { ...(def === undefined ? {} : { def }), partial: true })
        : own(record);
  return titled === undefined || titled.trim() === "" ? named : { name: titled, pending: false };
}
