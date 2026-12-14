# create-admigo

Create a standalone Admigo admin app over an existing backend:

```sh
npm create admigo -- --source openapi --input ./openapi.json
pnpm create admigo --source openapi --input ./openapi.json
yarn create admigo --source openapi --input ./openapi.json
bun create admigo --source openapi --input ./openapi.json
```

The executable forwards to `@admigo/cli/run` with the `init` command. All init
flags are supported, including `--dir`, `--yes`, `--no-install` and
`--no-star-hint`. Dependencies install with the project's detected manager.
There are no library exports, postinstall messages, or telemetry.
