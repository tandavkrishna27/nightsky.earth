# Production dependency audit repair

The December 2026 production audit reports seven affected packages: `@hono/node-server`, `body-parser`, `hono`, `qs`, `ws`, `zod`, and `zod-validation-error`. Zod 3 has no patched 3.x release for GHSA-mrhx-c7xc-m3w5, so the existing direct Zod 3 pin requires a reviewed move to Zod 4.

## Execution

1. Reproduce the production audit from the locked baseline and record the dependency paths. Keep this change separate from optional MCP analytics.
2. Apply compatible transitive updates first, then update direct Zod and its error adapter. Keep MCP packages on supported version ranges.
3. Run TypeScript, the full offline suite, compiled MCP transport tests, production build, and production audit on the exact lockfile. Repair behavioral differences explicitly; do not silence the audit or weaken input limits.
4. Review the diff for schema behavior, request validation, source contracts, and packaging. Open a dedicated PR against `codex/plugin-v1`; merge only after required CI succeeds.
5. Rebase the opt-in analytics PR on the fixed base, rerun its checks, and resume guarded deployment with collection off.

## Release boundaries

This branch changes dependency compatibility only. It does not configure analytics, alter quotas, call upstream providers, or deploy an image. A passing audit is necessary but is not sufficient evidence that Zod 4 preserves all runtime behavior; the offline suite and targeted MCP checks are separate gates.

## Local review result

- Direct MCP node/server, `ws`, Zod, and `zod-validation-error` releases are pinned exactly. Compatible locked transitive releases cover Hono, its node adapter, `body-parser`, and `qs`.
- `npm audit --omit=dev --audit-level=moderate`: zero production findings. A separate full-tree audit still reports 13 development/optional findings, so the production result must not be described as a repository-wide zero-vulnerability result.
- `npm run check`, `npm run build:plugin`, the full offline suite (1,927 passed, seven skipped), the standalone compiled plugin runtime check, and the MCP transport smoke tests passed. No provider calls were made.
- GitHub CI and image checks remain required before release.
