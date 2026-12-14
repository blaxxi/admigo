import boundaries from "eslint-plugin-boundaries";

const PUBLIC_API = "index.ts";

const LAYERS = ["app", "pages", "widgets", "features", "entities", "shared"];

const layer = (type) => ({ element: { type } });
const publicApi = (type) => ({ element: { type, fileInternalPath: PUBLIC_API } });
const publicApis = (...types) => types.map(publicApi);

export function fsdBoundaries({ root, tsconfig }) {
  return {
    files: [`${root}/**/*.{ts,tsx}`],
    plugins: { boundaries },
    settings: {
      "import/resolver": { typescript: { project: tsconfig } },
      "boundaries/include": [`${root}/**/*`],
      "boundaries/files": [{ pattern: `${root}/{index,theme,catalog}.ts`, category: "entry" }],
      "boundaries/elements": [
        { type: "app", pattern: `${root}/app` },
        { type: "pages", pattern: `${root}/pages/*`, capture: ["slice"] },
        { type: "widgets", pattern: `${root}/widgets/*`, capture: ["slice"] },
        { type: "features", pattern: `${root}/features/*`, capture: ["slice"] },
        { type: "entities", pattern: `${root}/entities/*`, capture: ["slice"] },
        { type: "shared", pattern: `${root}/shared/*`, capture: ["segment"] },
      ],
    },
    rules: {
      "boundaries/no-unknown-files": "error",
      "boundaries/dependencies": [
        "error",
        {
          default: "disallow",
          policies: [
            { allow: { to: { module: { origin: ["external", "core"] } } } },
            { allow: { dependency: { relationship: { to: "internal" } } } },
            { from: { file: { categories: "entry" } }, allow: { to: layer("app") } },
            {
              from: layer("app"),
              allow: { to: publicApis("pages", "widgets", "features", "entities") },
            },
            { from: layer("pages"), allow: { to: publicApis("widgets", "features", "entities") } },
            { from: layer("widgets"), allow: { to: publicApis("features", "entities") } },
            { from: layer("features"), allow: { to: publicApi("entities") } },
            {
              from: layer("entities"),
              allow: {
                to: {
                  element: {
                    type: "entities",
                    fileInternalPath: "@x/{{from.element.captured.slice}}.ts",
                  },
                },
              },
            },
            { from: LAYERS.map(layer), allow: { to: publicApi("shared") } },
            {
              from: LAYERS.map(layer),
              allow: { to: { element: { type: "shared", captured: { segment: "ui" } } } },
            },
            { from: layer("shared"), allow: { to: layer("shared") } },
          ],
        },
      ],
    },
  };
}
