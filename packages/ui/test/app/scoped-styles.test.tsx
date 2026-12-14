import { afterEach, describe, expect, it } from "vitest";
import scoped from "../../src/app/styles/styles.scoped.css?inline";

const HOST_MARKUP = `
  <h1 data-testid="host-heading">Host</h1>
  <button data-testid="host-button">Host</button>
  <div class="admigo" data-testid="admin">
    <h1 data-testid="admin-heading">Admin</h1>
    <button data-testid="admin-button">Admin</button>
  </div>
  <div data-base-ui-portal><h1 data-testid="portal-heading">Popup</h1></div>
`;

let frame: HTMLIFrameElement | undefined;

async function hostPage(css: string): Promise<Document> {
  frame = document.createElement("iframe");
  frame.style.width = "800px";
  frame.style.height = "600px";
  document.body.append(frame);
  const loaded = new Promise((resolve) => frame?.addEventListener("load", resolve));
  frame.srcdoc = `<!doctype html><html><head><style>${css}</style></head><body>${HOST_MARKUP}</body></html>`;
  await loaded;
  const doc = frame.contentDocument;
  if (doc === null) throw new Error("The host frame has no document.");
  return doc;
}

function style(doc: Document, id: string): CSSStyleDeclaration {
  const element = doc.querySelector(`[data-testid="${id}"]`);
  if (element === null) throw new Error(`Missing ${id}`);
  return getComputedStyle(element);
}

afterEach(() => {
  frame?.remove();
  frame = undefined;
});

describe("scoped styles", () => {
  it("should_leave_host_elements_unreset_when_loading_scoped_styles", async () => {
    const doc = await hostPage(scoped);

    expect(style(doc, "host-heading").marginBlockStart).not.toBe("0px");
    expect(style(doc, "host-button").borderTopStyle).not.toBe("none");
    expect(doc.body.style.margin).toBe("");
    expect(getComputedStyle(doc.body).marginTop).not.toBe("0px");
  });

  it("should_reset_admin_and_popup_elements_when_loading_scoped_styles", async () => {
    const doc = await hostPage(scoped);

    expect(style(doc, "admin-heading").marginBlockStart).toBe("0px");
    expect(style(doc, "admin-heading").boxSizing).toBe("border-box");
    expect(style(doc, "admin-button").backgroundColor).toBe("rgba(0, 0, 0, 0)");
    expect(style(doc, "portal-heading").marginBlockStart).toBe("0px");
    expect(style(doc, "admin").fontFamily).not.toBe(getComputedStyle(doc.body).fontFamily);
    expect(style(doc, "admin").boxSizing).toBe("border-box");
  });

  it("should_apply_utilities_inside_the_admin_when_loading_scoped_styles", () => {
    expect(scoped).toMatch(/\.flex\s*\{/);
    expect(scoped).toContain("--admigo-accent");
  });
});
