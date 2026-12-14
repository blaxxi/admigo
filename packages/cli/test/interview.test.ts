import { expect, it } from "vitest";
import { interview } from "../src/interview/run.js";
import type { Prompter } from "../src/interview/run.js";
import { defaults } from "../src/interview/state.js";

it("should_ask_at_most_seven_questions_when_setup_is_interactive", async () => {
  const seen: string[] = [];
  const prompt: Prompter = {
    text: async (message, value) => {
      seen.push(message);
      return value;
    },
    select: async (message, options) => {
      seen.push(message);
      return options[0]!.value;
    },
    confirm: async (message) => {
      seen.push(message);
      return true;
    },
    note: () => {},
  };
  const state = await interview(defaults("admin", "http://localhost:8000"), { prompt });
  expect(seen).toHaveLength(7);
  expect(state.auth).toBe("cookie");
  expect(state.liveRead).toBe(false);
  expect(state.sensitiveFields).toContain("password");
});

it("should_keep_offline_defaults_when_yes_is_passed", async () => {
  const fail = () => {
    throw new Error("unexpected prompt");
  };
  const state = await interview(defaults("admin", "http://localhost:8000"), {
    yes: true,
    prompt: { text: fail, select: fail, confirm: fail, note: fail },
  });
  expect(state.liveRead).toBe(false);
});

it("should_reuse_answers_when_setup_is_saved", async () => {
  const saved = {
    ...defaults("resources/admin", "https://api.example.test"),
    audience: "Support",
    auth: "oidc" as const,
  };
  expect(await interview(saved, { saved: true })).toEqual(saved);
});

it("should_preselect_saved_proposals_when_interview_runs", async () => {
  const proposal = {
    ...defaults("admin", "http://localhost:8000"),
    auth: "bearer" as const,
    dangerousActions: "confirm" as const,
    environment: "staging" as const,
  };
  const state = await interview(proposal, {
    prompt: {
      text: async (_, value) => value,
      select: async (_, options, initial) => initial ?? options[0]!.value,
      confirm: async () => true,
      note: () => {},
    },
  });
  expect(state.auth).toBe("bearer");
  expect(state.dangerousActions).toBe("confirm");
  expect(state.environment).toBe("staging");
});
it("should_fail_fast_when_interactive_input_is_unavailable", async () => {
  await expect(interview(defaults("admin", "http://localhost:8000"))).rejects.toThrow("--yes");
});
it("should_normalize_directory_when_windows_path_is_saved", () => {
  expect(defaults("apps\\admin", "http://localhost:8000").directory).toBe("apps/admin");
});

it("should_record_nonproduction_origin_when_user_classifies_host_interactively", async () => {
  const proposal = {
    ...defaults("admin", "https://staging.example.test/api"),
    environment: "staging" as const,
  };
  const state = await interview(proposal, {
    prompt: {
      text: async (_, value) => value,
      select: async (_, options, initial) => initial ?? options[0]!.value,
      confirm: async () => true,
      note: () => {},
    },
  });
  expect(state).toHaveProperty("nonProductionOrigin", "https://staging.example.test");
});

function editing(edits: Readonly<Record<string, string>>, seen: string[] = []): Prompter {
  return {
    text: async (message, value) => {
      seen.push(message);
      return Object.entries(edits).find(([prefix]) => message.startsWith(prefix))?.[1] ?? value;
    },
    select: async (_, options, initial) => initial ?? options[0]!.value,
    confirm: async (message) => !message.startsWith("Use these defaults?"),
    note: () => {},
  };
}

it("should_edit_the_proposed_values_when_defaults_are_declined", async () => {
  const proposed = defaults("admin", "http://localhost:8000/api");
  const proposal = {
    ...proposed,
    defaults: { ...proposed.defaults, resources: ["products", "orders"] },
  };
  const state = await interview(proposal, {
    prompt: editing({
      "Admin location": "apps/back-office",
      "API base URL": "http://127.0.0.1:9000/api",
      Resources: "products",
      Languages: "en, de",
    }),
  });
  expect(state.directory).toBe("apps/back-office");
  expect(state.source.baseUrl).toBe("http://127.0.0.1:9000/api");
  expect(state.defaults.resources).toEqual(["products"]);
  expect(state.defaults.languages).toEqual(["en", "de"]);
  expect(state.defaults.currency).toBe(proposed.defaults.currency);
  expect(state.nonProductionOrigin).toBe("http://127.0.0.1:9000");
});

it("should_prefill_each_edit_with_the_proposal_when_defaults_are_declined", async () => {
  const proposal = defaults("admin", "http://localhost:8000/api");
  const state = await interview(proposal, { prompt: editing({}) });
  expect(state.directory).toBe(proposal.directory);
  expect(state.source).toEqual(proposal.source);
  expect(state.defaults).toEqual(proposal.defaults);
});

it("should_ask_again_when_an_edited_base_url_is_invalid", async () => {
  const seen: string[] = [];
  const answers = ["not a url", "http://localhost:9000"];
  const prompt = editing({}, seen);
  const state = await interview(defaults("admin", "http://localhost:8000"), {
    prompt: {
      ...prompt,
      text: async (message, value) =>
        message.startsWith("API base URL") ? answers.shift()! : prompt.text(message, value),
    },
  });
  expect(state.source.baseUrl).toBe("http://localhost:9000");
});

it("should_skip_the_resource_question_when_nothing_was_discovered", async () => {
  const seen: string[] = [];
  await interview(defaults("admin", "http://localhost:8000"), { prompt: editing({}, seen) });
  expect(seen.some((message) => message.startsWith("Resources"))).toBe(false);
});
