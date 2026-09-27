---
name: Brand-lab study IDs
description: Keep heading IDs and accessibility references unique across stacked visual studies.
---

Namespace heading IDs and their `aria-labelledby` references in every study shown on the same route. Reused generic IDs can resolve to an earlier study and mislabel later sections.

**Why:** A later study reused heading IDs from an earlier specimen; browser review selectors and assistive references could resolve to the first matching ID.

**How to apply:** Prefix IDs with the study/version when multiple specimens coexist, and verify each `aria-labelledby` target matches exactly one element.