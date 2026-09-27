# JUME Engineering Protocol

This protocol governs normal and overnight engineering in the JUME / Parallel Twin repository. Read it with `AGENTS.md`, `docs/FREEZE_REGISTRY.md`, `docs/ARCHITECTURE_PRINCIPLES.md`, and the relevant subsystem status documents.

## Work modes

### Read-only audit

Inspect and report only. No repository, database, fixture, external-service, deployment, or production writes.

### Controlled implementation

Make changes only within explicitly approved scope. Preserve frozen boundaries and stop at any HUMAN_GATE decision.

### Overnight engineering

Long-running autonomous work is permitted only within explicit scope and the strict stop conditions below. Time or usage pressure never justifies weakening verification or expanding authority.

## AUTO CONTINUE

Agents may autonomously continue with:

- repository inspection;
- source and architecture tracing;
- safe tests after inspecting side effects;
- deterministic development fixtures;
- documentation reconciliation;
- test coverage improvements;
- low-risk defensive fixes;
- clearly demonstrated bug fixes; and
- implementation already explicitly approved by a human.

AUTO CONTINUE does not override a freeze, HUMAN_GATE, data-safety rule, or task boundary.

## HUMAN_GATE

Stop and report before:

- accepting or freezing a subsystem;
- changing major product semantics or behavior;
- making a major schema architecture decision;
- performing a destructive database or data operation;
- changing monetization or the business model;
- changing After Dark or adult-content policy or implementation;
- publishing or deploying to production;
- performing an irreversible operation;
- weakening an existing security, privacy, ownership, permission, or entitlement boundary;
- changing Creator Sentiment Authority; or
- making a visual or product acceptance decision.

Human approval must be explicit and scoped. Prior approval for implementation is not approval to accept, freeze, publish, deploy, or expand the work.

## Overnight stop conditions

Stop safely if:

- requirements become materially ambiguous;
- repository evidence conflicts materially;
- safe tests cannot establish correctness;
- a frozen subsystem would need unauthorized modification;
- a schema or product architecture decision is required;
- external credentials or production data are required; or
- usage or resource limits prevent safe verification.

When stopping:

1. leave the repository in a coherent state;
2. do not bypass verification;
3. document completed work;
4. document remaining work;
5. identify the exact HUMAN_GATE or blocker; and
6. provide one resumable next step.

## Database safety

- Follow `db/README.md` and preserve environment separation.
- Never assume a Development database operation is safe for Production.
- Do not perform destructive production data operations without explicit human approval.
- Do not run DDL from HTTP handlers, application startup, or builds.
- Do not replay the legacy full schema against an existing database.
- Do not invent migrations merely to satisfy tests.
- Resolve exact targets before any authorized data operation and verify the result afterward.

## Testing

Tests are evidence, not permission to change product semantics.

- Never delete, skip, or weaken tests merely to make a build pass.
- Prefer focused tests first, then broader regression testing proportional to risk.
- Inspect tests for database, filesystem, network, fixture, or external-service write side effects before execution.
- Do not run a write-capable suite during a read-only audit.
- Report recorded historical results as recorded results, not as a fresh verification.
- Preserve accepted regression scenarios for frozen subsystems.

## Fixtures

- Keep deterministic review fixtures clearly separated from production behavior and data.
- Mark Development/manual-review state explicitly.
- Never allow fixture shortcuts, review cookies, synthetic identities, or preview controls to become production authorization paths.
- Do not treat fixture behavior as proof of authenticated production behavior unless that path was actually verified.

## Security and entitlement

Do not weaken:

- authentication;
- relationship and tenant isolation;
- Creator and Subscriber ownership boundaries;
- protected-media entitlement and server-side delivery authorization;
- content audience and Twin-permission separation; or
- surface permissions.

A closed security gate does not mean new security regressions should be ignored. The current closure is scoped to the documented Development MVP authorization/isolation gate, not general production security.

## Git and delivery

Default workflow:

`task branch -> inspect -> implement -> test -> review -> human decision -> merge`

- Work on a task branch rather than `main`.
- Keep changes scoped and reviewable.
- Do not rewrite shared history.
- No automatic merge to `main`.
- No automatic push unless explicitly authorized.
- No automatic production publish or deploy.
- No automatic acceptance or freeze.

## Overnight report format

At completion, report:

1. Objective
2. Branch / HEAD
3. What was inspected
4. Issues found
5. Changes made
6. Tests added or changed
7. Verification results
8. Frozen boundaries touched
9. HUMAN_GATE items
10. Remaining risks
11. Exact resumable next step
