import { useEditCopy } from "@/entities/resource";
import { titled, useSettings } from "@/shared/config";
import { useDocumentHead } from "@/shared/lib";
import { usePageTitleOverride } from "../model/page-crumbs";
import { useCachedRecord, useCrumbText, useCrumbTrail } from "./crumbs";
import { useNavSpot, useOnLeafPage } from "../model/nav-sections";

const ADMIGO = "Admigo";

export function DocumentTitle(): null {
  const crumbs = useCrumbTrail();
  const text = useCrumbText(crumbs);
  const { title, brand } = useSettings();
  const own = useOnLeafPage();
  const named = useNavSpot()?.leaf.title;
  const record = crumbs.find((crumb) => crumb.kind === "record");
  const edit = useEditCopy(record?.def);
  const row = useCachedRecord(crumbs);
  const editing = crumbs.some((crumb) => crumb.kind === "edit") && record !== undefined;
  const override = usePageTitleOverride();
  const trail = crumbs
    .filter((crumb) => crumb.kind !== "ancestor")
    .filter((crumb) => !(editing && (crumb.kind === "record" || crumb.kind === "edit")))
    .map(text)
    .reverse();
  const parts =
    override !== undefined
      ? [override, ...trail.slice(-1)]
      : own && named !== undefined
        ? [named, ...trail.slice(-1)]
        : trail;
  const lead = editing ? [edit(row ?? {}).title(text(record))] : [];
  const templated = title.template !== undefined && crumbs[0]?.kind === "workspace";
  const page = [...lead, ...(templated ? parts.slice(0, -1) : parts)].join(title.separator);
  const full = templated
    ? titled(title, page, crumbs[0] === undefined ? brand.name : text(crumbs[0]))
    : [...lead, ...parts, ...(title.suffix ? [ADMIGO] : [])].join(title.separator);
  useDocumentHead(full, title.favicon);
  return null;
}
