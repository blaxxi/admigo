# Admin

This standalone Vite app mounts AdmigoApp. Use your package manager to run dev, build, lint or validate.

Edit src/admin.config.ts for overrides and interview answers. Run admigo init --refresh here to regenerate metadata while keeping overrides. Source provenance is recorded on every generated resource.

<!-- ADMIGO_OPENAPI_README -->

The API must enforce authorization and tenant isolation. Configure your existing sign-in endpoints in src/app/auth.ts. The generated mechanism supplies the sign-in screen, request credentials, headers, query parameters and session recovery. The installer fills in the current-user, sign-in, sign-out and CSRF endpoints it finds in the schema; HTTP Basic and API keys are checked against the first list endpoint when the schema has no current-user endpoint. Check these URLs against your backend. For API keys, set the name and header or query location; for OIDC, set the issuer and public client ID. When a gateway in front of the host signs people in (an identity-aware proxy), auth.ts uses `kind: "gateway"`: no sign-in page, the user read from `me`, and a notice to reload after any 401; `label`, `ended` and `signOutUrl` set its copy and sign-out link. Custom auth requires implementing the exported mechanism. Cookie sessions use credentials: include; deploy on your existing auth domain or configure CORS and SameSite in the backend. Never put secrets in VITE_ variables or committed configuration.

In development the dev server can forward API calls (VITE_API_URL=/<prefix> with API_PROXY_TARGET), and API_PROXY_ROUTES lists backend routes outside the prefix (such as /login,/logout,/sanctum) that go to the same backend origin. To sign those calls, for example with a gateway identity, create src/app/dev-proxy.ts exporting `headers()` (sync or async). The headers carry your credentials, so the dev server adds them only to same-origin requests from this app (the app's client sends an `x-admigo-dev` marker in development only, which is stripped before forwarding), only while it listens on localhost, and never for a cross-site page or another machine. Do not set server.host to share a dev server that signs requests.

Sensitive fields are hidden in overrides, not redacted by the backend. Review nested sensitive fields and backend responses. Soft deletion stays disabled until mapped to the backend's soft-delete operation. Currency and language are passed to AdmigoApp; the timezone and deployment answers document the intended environment for deployment.

The build fits a strict Content-Security-Policy (`default-src 'self'` without `'unsafe-eval'`): src/app/strict-csp.ts switches Zod to jitless before any schema is built, so keep it the first import of src/app/main.tsx, and vite.config.ts never inlines fonts or images as `data:` URLs (`build.assetsInlineLimit: 0`).

index.html sets `<meta name="referrer" content="no-referrer">`, so links from the admin to public pages never tell those sites the admin's address. Send the same policy from the host as a `Referrer-Policy: no-referrer` header (it also covers files and redirects the meta tag does not reach); keep it when you edit index.html.

Generated mode means metadata is captured at generation time; the app still reads and writes the configured backend at runtime. Mock mode uses MSW. Review inferred code/probe metadata before enabling writes.
