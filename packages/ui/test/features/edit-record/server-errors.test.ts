import { AdminError } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { serverErrors } from "../../../src/features/edit-record/model/server-errors";

const UNPROCESSABLE = 422;

describe("server errors", () => {
  it("should_show_the_server_message_when_a_validation_answer_names_no_field", () => {
    const error = new AdminError("validation", "Unknown make X: new makes are not created here.", {
      status: UNPROCESSABLE,
    });

    expect(serverErrors(error, ["make"])).toEqual({
      fields: [],
      form: "Unknown make X: new makes are not created here.",
    });
  });

  it("should_keep_the_form_error_empty_when_fields_carry_the_messages", () => {
    const error = new AdminError("validation", "The name is required.", {
      status: UNPROCESSABLE,
      fieldErrors: { name: ["The name is required."] },
    });

    expect(serverErrors(error, ["name"])).toEqual({
      fields: [{ name: "name", message: "The name is required." }],
      form: undefined,
    });
  });
});
