# Review Ledger: agent-ready-starter

Last reviewed: not yet (seed ledger written at repo creation)
Stage: Demo. No real users, no persistent personal data, not deployed.
Next milestone: Public release as a reference repo.

## Open: Now
- (none)

## Open: Before public release
- [ ] **Pin workflow actions by SHA**: `.github/workflows/*.yml`. Workflows reference tags; run `scripts/pin-actions.sh` and commit. *(raised at creation)*
- [ ] **Run both workflows once on a throwaway branch**: neither has executed on GitHub. *(raised at creation)*

## Deferred: trigger stated
- [ ] **Authentication and per-user data**: trigger: before storing anything that belongs to a person. The API has no accounts. *(raised at creation)*
- [ ] **Move from SQLite to Postgres**: trigger: before any deployment with more than one process or real data. *(raised at creation)*

## Accepted risk
- **Unauthenticated task API**: accepted at creation. Rationale: demo data only, CSRF-protected, not deployed. Revisit if: it is deployed with public write access.

## Closed
- (none)

## Not applicable: do not re-raise
- Microservices, Kubernetes, event sourcing, a design system: out of proportion for a demo this size.
- Test coverage percentage: tests pin behavior that matters; a number would not add signal.

## Product
- Not applicable. This is a reference repo, not a product.

## Decisions logged
- Creation: one check command, hooks for rules that can't bend, agent proposes and CI verifies (see `docs/adr/`).
