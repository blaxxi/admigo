import cli from "../package.json" with { type: "json" };
import core from "../../core/package.json" with { type: "json" };
import ui from "../../ui/package.json" with { type: "json" };

export const versions = { cli: cli.version, core: core.version, ui: ui.version };

const PRERELEASE = /^\d+\.\d+\.\d+-/;

export function rangeOf(version: string): string {
  return PRERELEASE.test(version) ? version : `^${version}`;
}
