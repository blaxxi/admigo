---
"@admigo/ui": patch
"@admigo/cli": patch
---

Text no longer goes below 12px: sidebar section labels, count badges, chart axes and value labels, the workspace initial, command menu group headings, tile captions, locale chips, map labels and the version badge moved from 11px to 12px. 11px (`text-2xs`) now belongs to keyboard hints and to the initials of 16px and 20px avatars, which are sized to their disc. `admigo check ui` fails on any other text under 12px as `scale.small-text`.
