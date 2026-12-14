import { resolve } from "node:path";
import { assertRegularPath, InstallerError, isInside } from "@admigo/cli/operations";

export async function localPath(root: string, input: string): Promise<string> {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(input))
    throw new InstallerError(
      "invalid_path",
      "Use a local source snapshot; remote inputs require a consented probe",
    );
  const path = resolve(root, input);
  if (!isInside(root, path))
    throw new InstallerError("invalid_path", "Path is outside the project root");
  await assertRegularPath(path);
  return path;
}
