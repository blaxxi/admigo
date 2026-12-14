# Security policy

Security fixes target the latest `1.0.0-beta.N` release. Upgrade to the current
beta before checking whether a reported vulnerability still applies.

## Private reporting

Use [Report a vulnerability](https://github.com/blaxxi/admigo/security/advisories/new)
to open a private GitHub Security Advisory. Include the affected package and
version, reproduction steps, expected impact and a minimal example without live
credentials. Maintainers will coordinate investigation and disclosure in that
private advisory.

Do not open public issues or Discussions for vulnerabilities. Do not include
secrets or other people's data in a report. If a credential has been exposed,
revoke it with its provider before sharing the reproduction.

Admigo runs against your API. Your API must enforce authentication, authorization
and tenant boundaries independently of the interface.
