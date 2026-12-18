---
"@thomas-powers-jr/cadence-core": patch
---

`boundary-scan` and `build task`'s record-time boundary check now read git's file lists with `-z`. Before, a file name holding non-ASCII letters (such as `café.ts`) came back quoted and octal-escaped, and an untracked or modified name holding a space came back in quotes, so under `boundaryEnforcement: block` a DRAFT that declared the file was refused with the escaped name as an offender, and a bypass recorded the escaped name. Names are now matched and reported as written. The same fix reaches the files-outside-boundary anomaly check, which reads the touched files `build task` records. A phase already in progress when you upgrade may hold escaped names in `PROGRESS.json` from tasks recorded earlier, so the next recording can list such a file again under its real name.
