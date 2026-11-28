---
name: update-plotwise-version
description: Update Plotwise's visible version ID to the current UTC date and time when asked to bump, refresh, or update the version.
---

# Update the Plotwise version ID

When asked to update the version ID:

1. Read the current version ID in `index.html` and confirm there is exactly one element with `id="versionId"`.
2. Generate a fresh UTC timestamp with `date -u '+v%Y.%m.%d-%H%M%SZ'`. The format is `vYYYY.MM.DD-HHmmssZ`.
3. Replace only the text inside the `#versionId` element in `index.html`. Do not change the app behavior, styling, or other version metadata.
4. Verify the element contains the generated ID and that `app.js` still passes `node --check`.
5. Report the new version ID.

If the date command is unavailable, use the current UTC date and time provided by the environment. Never guess a timezone or reuse an old timestamp.
