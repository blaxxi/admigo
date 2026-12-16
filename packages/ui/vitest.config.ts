import { playwright } from "@vitest/browser-playwright";
import { defineConfig, mergeConfig } from "vitest/config";
import {
  emulateColorScheme,
  emulatePrint,
  emulateReducedMotion,
  emulateTouch,
  stubBasemap,
} from "./test/browser-commands.js";
import viteConfig from "./vite.config.js";

const POLL_TIMEOUT_MS = 5_000;
const NATURAL_LANGUAGES = "de en es fi fr id it ja nl pt ru sv uk vi zh".split(" ");

export default mergeConfig(
  viteConfig,
  defineConfig({
    optimizeDeps: {
      exclude: ["maplibre-gl"],
      include: [
        "@dicebear/core",
        "@tanstack/react-hotkeys",
        "@tanstack/react-pacer",
        "country-flag-icons/react/3x2",
        ...NATURAL_LANGUAGES.map((language) => `chrono-node/${language}`),
        "es-toolkit",
        "libphonenumber-js/min",
        "motion/react",
        "streamdown",
      ],
    },
    test: {
      name: "ui",
      sequence: { groupOrder: 2 },
      setupFiles: ["../../tooling/browser-setup.js"],
      include: ["test/**/*.test.tsx"],
      expect: { poll: { timeout: POLL_TIMEOUT_MS } },
      browser: {
        enabled: true,
        headless: true,
        provider: playwright(),
        instances: [{ browser: "chromium", maxWorkers: 2 }],
        commands: {
          emulateColorScheme,
          emulatePrint,
          emulateReducedMotion,
          emulateTouch,
          stubBasemap,
        },
      },
    },
  }),
);
