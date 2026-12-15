---
"@admigo/core": patch
---

A read (GET) is never marked destructive by its name any more, so an operation such as `orders.refundRules` no longer asks for a confirmation, and `admigo init` no longer writes one into the policy.
