import { z } from "zod";
import {
  componentsList,
  defaults,
  detectProject,
  installationSchema,
  kindsList,
  lookOptions,
  proposedSource,
  sourceKinds,
} from "@admigo/cli/operations";
import * as schemas from "../schemas.js";
import { LOCAL_READ } from "../session.js";
import type { Session } from "../session.js";

export function discoveryTools({ root, tool }: Session): void {
  tool(
    "detect_project",
    "Detect the project layout and package manager without network access.",
    LOCAL_READ,
    z.strictObject({}),
    schemas.project,
    () => detectProject(root),
  );
  tool(
    "list_sources",
    "List supported sources and the installer's local proposal and defaults.",
    LOCAL_READ,
    z.strictObject({}),
    z.object({
      kinds: z.array(z.string()),
      proposed: installationSchema.shape.source,
      defaults: installationSchema,
      warnings: z.array(z.string()),
    }),
    async () => {
      const project = await detectProject(root);
      const warnings: string[] = [];
      return {
        kinds: [...sourceKinds],
        proposed: await proposedSource(project, (text) => warnings.push(text)),
        defaults: defaults(project.directory, "http://localhost:8000"),
        warnings,
      };
    },
  );
  tool(
    "list_looks",
    "List theme presets, navigation shells and color schemes to pass to plan as preset, shell and scheme. Prefer look: { from } with the project's site folder or URL so the admin matches its brand.",
    LOCAL_READ,
    z.strictObject({}),
    z.object({
      presets: z.array(z.object({ id: z.string(), name: z.string(), summary: z.string() })),
      shells: z.array(z.object({ id: z.string(), label: z.string() })),
      schemes: z.array(z.object({ id: z.string(), label: z.string() })),
    }),
    async () => {
      const { presets, shells, schemes } = lookOptions();
      return { presets: [...presets], shells: [...shells], schemes: [...schemes] };
    },
  );
  tool(
    "list_components",
    "List the building blocks exported by @admigo/ui (shell parts, views and insight widgets) and the field kinds, with import and usage.",
    LOCAL_READ,
    z.strictObject({}),
    z.object({
      components: z.array(
        z.object({ name: z.string(), group: z.string(), summary: z.string(), usage: z.string() }),
      ),
      kinds: z.array(z.object({ name: z.string(), summary: z.string(), usage: z.string() })),
    }),
    async () => ({ components: [...componentsList()], kinds: [...kindsList()] }),
  );
}
