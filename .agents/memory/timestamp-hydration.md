---
name: Hydrated timestamp formatting
description: Keep server-rendered timestamp output consistent across server and browser environments.
---

For deterministic server-rendered fixtures, set an explicit locale and timezone for both calendar-boundary calculations and displayed labels. Keep ordinary production chat timestamps in their established local format unless product requirements call for a fixed zone.

**Why:** The server and a user's browser can use different timezones or locales. The same timestamp may then produce different day labels or time strings during hydration.

**How to apply:** Pass the same explicit locale and timezone through every date-part and `Intl.DateTimeFormat` operation in fixture rendering. Do not pin only the display formatter while leaving day-boundary calculations local.