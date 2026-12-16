---
"@admigo/ui": patch
"@admigo/cli": patch
---

Phones no longer zoom the page when a field takes focus: under a coarse pointer inputs, text areas and selects use 16px text, and toggles, locale chips, the period control and tile legends grow to the 40px touch height with the other controls. `admigo check ui` runs its phone pass as a touch screen, accepts 28–44px controls there, and reports a typed field under 16px as `form.touch-text`.
