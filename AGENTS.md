# JUME / Parallel Twin Agent Guide

This repository is JUME / Parallel Twin. JUME is the relationship layer for the creator economy.

Core flow:

`Real Creator -> Authorized AI Twin -> Relationship -> Subscriber`

Core product and economic principles:

- AI sells continuity. Humans sell scarcity.
- The AI model is replaceable infrastructure.
- The durable product asset is Creator x Subscriber relationship state.

## Read governance first

Before substantial work, inspect:

1. `AGENTS.md`
2. `docs/FREEZE_REGISTRY.md`
3. `docs/ARCHITECTURE_PRINCIPLES.md`
4. `docs/ENGINEERING_PROTOCOL.md`
5. Relevant subsystem status documents and repository evidence

Dedicated current status documents are stronger evidence than historical handoff captures. Record uncertainty when evidence differs; do not invent certainty.

## Frozen boundaries

Do not modify an accepted or frozen subsystem unless:

- a demonstrated regression requires a fix;
- a required production integration makes change unavoidable; or
- a human explicitly approves versioned evolution.

Never reopen frozen work for cosmetic cleanup or opportunistic refactoring. Check `docs/FREEZE_REGISTRY.md` before changing protected behavior or files.

## HUMAN_GATE

Explicit human approval is required before:

- accepting or freezing a subsystem;
- major schema architecture changes;
- destructive or production data operations;
- monetization or business-model changes;
- After Dark or adult-content policy or implementation changes;
- production publish or deployment;
- major product behavior changes; or
- visual or product acceptance decisions.

## AUTO CONTINUE

Agents may autonomously:

- inspect code and trace architecture;
- run safe tests after checking for database or write side effects;
- create deterministic development fixtures;
- improve test coverage;
- fix clearly demonstrated bugs;
- perform implementation already approved by a human; and
- update documentation to match verified repository reality.

These activities must respect frozen boundaries and HUMAN_GATE rules.

## Never trade correctness for continuation

Never weaken tests, bypass verification, degrade architecture, or change product semantics merely to finish a task or conserve usage limits.

If work cannot safely continue:

1. preserve a coherent, resumable checkpoint;
2. report the exact blocker; and
3. stop.

## Git

- Work on task branches, not `main`.
- Do not push, merge, publish, or deploy unless explicitly authorized.
- Keep commits scoped and reviewable.
- Never rewrite shared history.
