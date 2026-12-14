import { addDays, format } from "date-fns";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import { RecordList } from "../../src";
import { teamflowAdmin } from "../msw/teamflow";
import { renderShell } from "../shell";
import { fixClock, freeClock } from "../clock";
import "../../src/app/styles/styles.css";

const ORG = "00000000-0000-4000-8000-000000000001";
const LONG_TITLE = "Investigate accessibility statement for the parent portal";
const DAY = "yyyy-MM-dd";

function DueSoon() {
  return <RecordList resource="tasks" variant="due" label="My tasks due soon" />;
}

afterEach(() => cleanup());

beforeEach(() => fixClock());
afterEach(() => freeClock());

describe("due list", () => {
  it("should_keep_a_long_title_whole_on_a_phone", async () => {
    await renderShell("/", {
      admin: teamflowAdmin({
        tasks: [
          {
            id: "t1",
            organization_id: ORG,
            title: LONG_TITLE,
            status: "in_progress",
            due_on: format(addDays(new Date(), 1), DAY),
          },
        ],
      }),
      home: DueSoon,
      views: {},
      viewport: { width: 390, height: 844 },
    });
    const title = () =>
      [...document.querySelectorAll<HTMLElement>('[data-slot="due-group"] li *')].find(
        (element) => element.children.length === 0 && element.textContent === LONG_TITLE,
      );
    await expect.poll(() => title()).toBeDefined();

    const element = title();
    expect((element?.scrollWidth ?? 0) <= (element?.clientWidth ?? 0) + 1).toBe(true);
  });

  it("should_name_the_related_record_of_each_due_row_when_there_is_room", async () => {
    await renderShell("/", {
      admin: teamflowAdmin({
        projects: [{ id: "p1", organization_id: ORG, name: "Parent portal" }],
        tasks: [
          {
            id: "t1",
            organization_id: ORG,
            project_id: "p1",
            title: "Ship export",
            status: "in_progress",
            due_on: format(addDays(new Date(), 1), DAY),
          },
        ],
      }),
      home: DueSoon,
      views: {},
      viewport: { width: 1440, height: 900 },
    });

    await expect
      .poll(() => document.querySelector('[data-slot="due-group"] li')?.textContent ?? "")
      .toContain("Parent portal");
  });
});
