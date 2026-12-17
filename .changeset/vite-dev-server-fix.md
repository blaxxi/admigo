---
"@admigo/cli": patch
---

New admins now ask for Vite `^8.3.7` or later. Vite 8.3.0 to 8.3.6 let a dev server opened to the network run code sent by another machine. Existing admins should update Vite in their own `package.json`.
