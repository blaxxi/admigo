#!/usr/bin/env node
import { run } from "@admigo/cli/run";

await run(["init", ...process.argv.slice(2)]);
