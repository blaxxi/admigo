---
"@admigo/ui": patch
"@admigo/cli": patch
---

File and image fields draw a file picker instead of the browser's own control: a drop zone that takes a dropped or chosen file, then shows its name, size and a thumbnail for a picture, with Replace and Remove. `admigo check ui` reports a browser file control left on a form as `form.native-file`.
