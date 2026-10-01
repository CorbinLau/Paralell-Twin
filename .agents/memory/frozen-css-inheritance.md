---
name: Frozen CSS inheritance
description: Preserving accepted reference appearances while evolving shared production CSS.
---

Restoring legacy color tokens is not enough to preserve a frozen reference when shared CSS changes. Preserve original declarations and selector specificity, and neutralize newly introduced properties which had no original counterpart.

**Why:** The production theme pass initially left light legacy controls with inherited Ivory text and changed shared control dimensions despite their own stylesheets being untouched. Prefixing legacy selectors would also increase their specificity and override module styles which originally won.

**How to apply:** For future global visual changes, inspect inherited styles as well as local modules. Keep production opt-ins distinguishable from references that reuse the same component classes. Check reference routes outside the development route group too. Verify isolation in a real browser; native scope support is a compatibility requirement, not something TypeScript or a source regex can establish.