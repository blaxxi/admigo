import { evaluateRule } from "@admigo/core";
import type { AdminResource } from "@admigo/core";
import type { ReactElement } from "react";
import { useCreatedAnswer, PrimaryAction } from "@/features/edit-record";
import { useTemplate } from "@/entities/resource";
import { recordSettings, useSettings } from "@/shared/config";
import type { MetaTone } from "@/shared/config";
import { Callout } from "@/shared/ui/blocks";
import { useRuleRecord } from "../model/use-linked-paths";
import type { CalloutTone } from "@/shared/ui/blocks";

type Row = Readonly<Record<string, unknown>>;

const TONE = {
  info: "info",
  success: "positive",
  warning: "warning",
  error: "danger",
} as const satisfies Readonly<Record<MetaTone, CalloutTone>>;

export function RecordNotices({
  resource,
  id,
  record,
}: {
  readonly resource: AdminResource;
  readonly id: string;
  readonly record: Row;
}): ReactElement | null {
  const { records } = useSettings();
  const fill = useTemplate();
  const notices = recordSettings(records, resource.def.name).notices ?? [];
  const ruled = useRuleRecord(
    resource.def,
    record,
    notices.map((notice) => notice.when),
  );
  const created = useCreatedAnswer();
  const shown = notices.flatMap((notice) => {
    const scope = notice.from === "created" ? created : ruled;
    if (scope === undefined || !evaluateRule(notice.when, { ...scope })) return [];
    const title = fill(notice.title, record, { def: resource.def });
    if (title === undefined) return [];
    const body =
      notice.body === undefined ? undefined : fill(notice.body, record, { def: resource.def });
    return [{ notice, title, body, tone: notice.tone ?? "warning" }];
  });
  if (shown.length === 0) return null;
  return (
    <div data-slot="record-notices" className="flex min-w-0 flex-col gap-2">
      {shown.map(({ notice, title, body, tone }) => (
        <div key={notice.title} data-slot="record-notice" data-tone={tone}>
          <Callout
            tone={TONE[tone]}
            title={title}
            {...(body === undefined ? {} : { children: body })}
            {...(notice.action === undefined
              ? {}
              : {
                  action: (
                    <PrimaryAction
                      resource={resource}
                      id={id}
                      record={record}
                      placement="detail"
                      variant="outline"
                      operation={notice.action}
                      {...(notice.actionLabel === undefined
                        ? {}
                        : { buttonLabel: notice.actionLabel })}
                    />
                  ),
                })}
          />
        </div>
      ))}
    </div>
  );
}
