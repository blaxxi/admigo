const SHOWN = /^(?:application\/pdf|text\/html|image\/|text\/plain)/;
const RELEASE_MS = 60_000;

export function fileOpening(file: Blob): "open" | "download" {
  return SHOWN.test(file.type) ? "open" : "download";
}

export function downloadName(file: Blob, name: string): string {
  return file instanceof File && file.name !== "" ? file.name : name;
}

export function deliverFile(file: Blob, name: string): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.rel = "noopener";
  if (fileOpening(file) === "open") link.target = "_blank";
  else link.download = downloadName(file, name);
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), RELEASE_MS);
}
