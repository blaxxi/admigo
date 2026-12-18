import { join, resolve } from "node:path";
import { writeFile } from "node:fs/promises";
import type { FileWriter } from "../../generation/changes.js";
import { prompts } from "../../interview/run.js";
import { registerWorkspace } from "../../project/workspace.js";
import { fileSpec, localTarballs } from "../../project/tarballs.js";
import { metadataText, policyText, renderApp } from "../../generation/render.js";
import { replaceGenerated, writeApp } from "../../generation/write.js";
import { extendOrval } from "../../generation/orval.js";
import { writeInstallation } from "../../config/load.js";
import type { OverrideEdits, RefreshBase } from "../../config/load.js";
import { checkTheme, contrastLines, updatedTheme } from "../../theme/look.js";
import { applySiteLook } from "../theme.js";
import { sourceRootOf } from "./source.js";
import type { Draft, InitContext } from "./draft.js";
import { settleNavigation } from "../../generation/navigation.js";
import { formattingFor } from "../../internal/files.js";
import { schemaSnapshot } from "../../sources/load.js";
import { exists } from "../../project/detect.js";

export async function writeDraft(
  context: InitContext,
  draft: Draft,
  output: { readonly writer?: FileWriter; readonly edits: OverrideEdits },
): Promise<(() => Promise<void>) | false | undefined> {
  const { options, io, log, project } = context;
  const { directory, previous } = draft;
  const { writer } = output;
  if (previous) {
    await refresh(draft, previous, log, writer, output.edits);
    if (draft.review?.navigation)
      await settleNavigation(draft.review.navigation, {
        log,
        ...(options.navigation && { choice: options.navigation }),
        ...(draft.interactive && { prompt: io.prompt ?? prompts }),
        ...(writer && { writer }),
      });
    if (draft.site) await applySiteLook(directory, draft.site, log, writer);
  } else await scaffold(context, draft, writer);
  const confirm = options.registerWorkspace
    ? async () => true
    : io.plan || options.yes || (!io.prompt && !process.stdin.isTTY)
      ? undefined
      : (message: string) => (io.prompt ?? prompts).confirm(message);
  const registration =
    draft.state.workspace === "standalone"
      ? undefined
      : await registerWorkspace(project, directory, {
          log,
          ...(writer && { writer }),
          ...(confirm && { confirm }),
        });
  if (
    draft.source.kind === "openapi" &&
    (!previous || (await exists(join(directory, "orval.config.ts"))))
  )
    await extendOrval(directory, writer).catch(async (error: unknown) => {
      if (registration) await registration();
      throw error;
    });
  return registration;
}

async function localPackages(
  from: string,
  cwd: string,
  directory: string,
): Promise<ReadonlyMap<string, string>> {
  const found = await localTarballs(from, cwd);
  return new Map(
    [...found.values()].map((tarball) => [tarball.name, fileSpec(directory, tarball.path, false)]),
  );
}

async function scaffold(context: InitContext, draft: Draft, writer: FileWriter | undefined) {
  const { options, cwd, log, project } = context;
  const { directory, state, result, keep, exclude, recipe, look } = draft;
  const packages = options.tarballs && (await localPackages(options.tarballs, cwd, directory));
  for (const line of contrastLines(checkTheme(updatedTheme(look)))) log(line);
  const files = await renderApp({
    look,
    state,
    generated: result.generated,
    mapping: result.mapping,
    recipe,
    adapterOptions: result.adapterOptions,
    projectRoot: project.root,
    directory,
    manager: project.manager,
    warn: log,
    exclude,
    ...(packages && { packages }),
    ...(project.packageManager && { packageManager: project.packageManager }),
  });
  if (result.document) {
    const snapshot = schemaSnapshot(state.source.kind, result.document);
    files[snapshot.file] = snapshot.text;
  }
  await writeApp(directory, files, writer, keep);
  if (
    project.manager === "yarn@berry" &&
    (project.layout !== "workspace" || state.workspace === "standalone")
  )
    if (writer) await writer(join(directory, "yarn.lock"), "");
    else await writeFile(join(directory, "yarn.lock"), "");
}

async function refresh(
  draft: Draft,
  previous: RefreshBase,
  log: (message: string) => void,
  writer: FileWriter | undefined,
  edits: OverrideEdits,
) {
  const { directory, state, result } = draft;
  const formatting = await formattingFor(join(directory, "package.json"));
  const report = (file: string, patch: string, unchanged: string) =>
    log(patch ? `Updated ${file}` : unchanged);
  report(
    "src/admin.policy.ts",
    await replaceGenerated(
      directory,
      "src/admin.policy.ts",
      await policyText(state, result.generated, formatting),
      writer,
    ),
    "Safety policy unchanged",
  );
  if (
    writer ||
    draft.adopted ||
    edits.change ||
    edits.exclude?.length ||
    JSON.stringify(state) !== JSON.stringify(previous.installation) ||
    result.adapterOptions
  )
    report(
      "src/admin.config.ts",
      await writeInstallation(directory, state, result.adapterOptions, writer, edits),
      "Configuration unchanged",
    );
  report(
    "src/admin.generated.ts",
    await replaceGenerated(
      directory,
      "src/admin.generated.ts",
      await metadataText(result.generated, formatting),
      writer,
    ),
    "Metadata unchanged",
  );
  const snapshot =
    result.document === undefined ? undefined : schemaSnapshot(state.source.kind, result.document);
  if (
    snapshot &&
    resolve(sourceRootOf(directory, state.directory), state.source.input ?? "") !==
      join(directory, snapshot.file)
  )
    report(
      `${snapshot.file} (generated snapshot)`,
      await replaceGenerated(directory, snapshot.file, snapshot.text, writer),
      "Schema snapshot unchanged",
    );
}
