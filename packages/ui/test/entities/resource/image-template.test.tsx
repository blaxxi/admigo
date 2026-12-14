import { describe, expect, it } from "vitest";
import { Cell } from "../../../src/entities/resource";
import { createTestAdmin, customer } from "../../factories";
import { lumen } from "../../msw/lumen";
import { renderWithProviders } from "../../render";

const ICON = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' height='10' width='";
const QUERY = { filters: [], sort: [], page: { kind: "offset" as const, page: 1, perPage: 10 } };

describe("record image from a template", () => {
  it("should_show_a_picture_filled_from_the_row_when_the_resource_names_a_derived_image", async () => {
    const admin = createTestAdmin(
      [lumen.list("customers", [customer(1, { email: "ada@acme.test" })])],
      {
        resources: {
          customers: {
            imageField: "logo",
            fields: {
              logo: {
                type: "url",
                label: "Logo",
                derive: { template: `${ICON}{id}0'/>` },
              },
            },
          },
        },
      },
    );
    const resource = admin.resource("customers");
    const page = await resource.list(QUERY);
    const row = page.items[0] ?? {};
    const field = resource.def.fields.find((candidate) => candidate.name === "name");
    if (field === undefined) throw new Error("customers has no name field");

    await renderWithProviders(<Cell def={resource.def} field={field} record={row} />, { admin });

    await expect
      .poll(() => document.querySelector("img")?.getAttribute("src"))
      .toBe(`${ICON}10'/>`);
  });
});
