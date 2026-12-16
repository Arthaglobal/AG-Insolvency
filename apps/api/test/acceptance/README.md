# Acceptance tests AT-01 … AT-06

End-to-end tests for AGIRCP-SSD-PKG-001 §7, run over HTTP against a separate copy of the built API and a
separate test database. They never touch the live `agi` database or the API on port 4100.

| File | Test |
|---|---|
| `at01-case-access.at.test.ts` | AT-01 Case access |
| `at02-register-notices.at.test.ts` | AT-02 Register and notices |
| `at03-attendance-votes.at.test.ts` | AT-03 Attendance and votes |
| `at04-decisions-minutes.at.test.ts` | AT-04 Decisions and minutes |
| `at05-provider-tribunal.at.test.ts` | AT-05 Provider and tribunal |
| `at06-handover-restore.at.test.ts` | AT-06 Handover and recovery (includes a backup and restore) |

Steps of the specification that the product cannot do yet are listed as `todo` tests, each saying what is
missing, so the report shows them instead of hiding them.

## Running them (Windows, PowerShell, from the repository root)

1. Once, or whenever you want a clean slate: create the test database `agi_test` with every migration,
   the protections and the made-up test data. It is dropped and made again each time.

   ```powershell
   pnpm --filter @agi/api test:acceptance:prepare
   ```

2. Run the tests (builds the API first):

   ```powershell
   pnpm --filter @agi/api test:acceptance
   ```

## How it stays away from live data

- Connections come from `AGI_TEST_DATABASE_URL` and `AGI_TEST_APP_DATABASE_URL`, or are made from
  `DATABASE_URL` and `APP_DATABASE_URL` in `apps/api/.env` with the database name changed to `agi_test`
  (`AGI_TEST_DB` to choose another). Nothing runs unless the database name ends in `_test`.
- The API under test runs from `dist/main.js` on port 4199 (`AGI_TEST_PORT`), from an empty temporary
  folder, so it reads no `.env`. It gets only the test connections and the test switches
  (`AGI_MACHINE=development`, `DEV_AUTH`, `COC_SYNTHETIC_RULES`, `COC_ALLOW_TEST_CONFIRM`). Emails and
  documents go to the temporary folder, case-law resume is off and IBBI fetching is off.
- AT-06 dumps `agi_test` with `pg_dump` and restores it into `agi_restore_test`, which is dropped
  afterwards. Set `PG_BIN` if the PostgreSQL tools are not in `C:\Program Files\PostgreSQL\<version>\bin`.
- Each test file opens its own new case through the API, so files do not depend on each other.
