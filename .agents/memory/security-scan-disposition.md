---
name: SQL scanner disposition
description: Distinguish raw pg-express scanner labels from reviewed SQL-injection evidence.
---

Report raw security scanner findings separately from the scoped manual security
review; do not silently turn a nonempty repository-wide scan into a clean scan.

**Why:** The pg-express SAST rule flagged SQL-injection risks even for literal SQL
and bound parameters through an injected query client. Changing a finite SQL
constant dispatch into literal queries did not remove those warnings.

**How to apply:** Trace whether input can control SQL text or identifiers, inspect
parameter binding and test hostile values. Preserve and explain false-positive
dispositions without globally suppressing the scanner. Existing dependency
advisories are separate from new-code findings; do not upgrade dependencies in a
scope that prohibits dependency changes.