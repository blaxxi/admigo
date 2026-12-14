# @admigo/cli

## 1.0.0-beta.1

### Patch Changes

- 28e3999: `admigo upgrade --to <version>` now moves an app installed from local tarballs to that registry version: it replaces the `file:` specs and drops the Admigo overrides and resolutions that pointed at the tarballs, and `admigo doctor` names that command on a local build.

## 1.0.0-beta.0

### Major Changes

- First public beta. The `admigo` command: create an admin app, check its UI, validate, upgrade and diagnose it.
