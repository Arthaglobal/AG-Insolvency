# Tests

- Unit tests sit beside the code they test: `apps/api/src/**/*.test.ts` (`pnpm test`).
- Acceptance tests AT-01 … AT-06 (AGIRCP-SSD-PKG-001 §7) are in `apps/api/test/acceptance/`, with how to
  run them against a separate test database. They live in the API package because they use its database
  client and build.
