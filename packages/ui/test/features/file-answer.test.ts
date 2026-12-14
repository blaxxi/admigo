import { describe, expect, it } from "vitest";
import { downloadName, fileOpening } from "../../src/features/edit-record/model/file-answer";

describe("file answers", () => {
  it("should_open_files_a_browser_can_show_and_download_the_rest", () => {
    expect(fileOpening(new Blob([], { type: "application/pdf" }))).toBe("open");
    expect(fileOpening(new Blob([], { type: "text/html" }))).toBe("open");
    expect(fileOpening(new Blob([], { type: "image/png" }))).toBe("open");
    expect(fileOpening(new Blob([], { type: "application/zip" }))).toBe("download");
  });

  it("should_keep_the_server_file_name_when_the_answer_has_one", () => {
    expect(downloadName(new File(["a"], "report-waitlist.csv"), "Export")).toBe(
      "report-waitlist.csv",
    );
    expect(downloadName(new Blob(["a"]), "Export")).toBe("Export");
  });
});
