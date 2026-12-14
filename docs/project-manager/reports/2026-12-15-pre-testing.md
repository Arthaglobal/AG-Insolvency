# Ready for internal testing? Report of 15 December 2026

Pre-testing work approved by the owner on 14 December 2026, for internal testing on a synthetic case around
21 December. All of it is on branch `claude/pre-testing-b40bdb`, pushed to GitHub, **not merged**. Plan
items `pm-web-build`, `pm-acceptance-tests` and `pm-live-switches`; register AGI-018, AGI-019, AGI-021,
AGI-036 and AGI-037.

## What passes

- **Web build (AGI-018): fixed.** The type error in `PeopleTab.tsx` is fixed. `pnpm typecheck` and the full
  `pnpm build` pass for the API and for the web app (18 pages).
- **Unit tests: 272 pass.** That is 30 more than before, covering parts that had no tests: email (headers,
  letters, .eml files), the document vault (storage, malware test file, hashes, file names), sign-in and
  maker/checker rules, the model resolution plan, the director's guide, the corporate directory and the
  plan file.
- **Test switches (AGI-021, AGI-037): guard built.** A new setting, `AGI_MACHINE`, says what kind of machine
  this is. One-click test sign-in (`DEV_AUTH`), made-up CoC rules (`COC_SYNTHETIC_RULES`) and confirming
  outcomes under them (`COC_ALLOW_TEST_CONFIRM`) now work only with `AGI_MACHINE=development`. If any of
  them is on and the machine is not marked as development, the API refuses to start and names the switch.
  This has 7 tests, and the README explains the setting.

## What is written but not yet run

- **Acceptance tests AT-01 to AT-06 (AGI-019).** They are in `apps/api/test/acceptance`. Each test opens
  its own new synthetic case and works through the real API, the way the screens do: invitations, register,
  notice, votes, minutes, hearings, handover. AT-06 also backs up the test database, restores it into a
  scratch database, and checks that roles, document hashes, audit chains and vote and delivery records
  survive the restore. **They have not been run yet.** They need a separate test database, `agi_test`, and
  creating it needs your OK. They refuse to run against any database whose name does not end in `_test`.
- **Spec steps the product cannot do yet** are marked "todo", so they show up in every run:
  1. Case search. There is no case search yet, so nothing can leak through one.
  2. Recording a recusal at a meeting. The quorum rule allows for recusals, but no screen or API records one.
  3. A vote with an unresolved denominator. An approved register always adds up to 100%, so this case
     cannot arise through the API to show that it blocks the result.
  4. The meeting-provider adapter (Zoom or Teams). Links are typed in by hand today, so a provisioning
     timeout cannot be simulated.
  5. Reassigning open actions to a new RP. An action's owner cannot be changed.

## What you need to do

1. **Before restarting the API after this branch is merged.** The laptop's `apps/api/.env` has the three
   test switches on and no `AGI_MACHINE`, so the API will refuse to start. While the laptop holds only test
   data, add this line to `apps/api/.env`, and also to `apps/web/.env.local` so the sign-in buttons keep
   working:

   ```
   AGI_MACHINE=development
   ```

   When a real case is to be kept on a machine, set `AGI_MACHINE=live` there instead and turn all three
   switches off. Sign-in will then need Cognito (M6 hosting). I have not changed the `.env` files.
2. **Database passwords (AGI-036).** The laptop's live passwords are still the ones in the committed
   `apps/api/.env.example`. Suggested steps, for you to run:
   - In `psql` as `postgres`, change both roles' passwords with `ALTER ROLE postgres PASSWORD '…';` and
     `ALTER ROLE agi_app PASSWORD '…';`.
   - Put the new passwords in `DATABASE_URL` and `APP_DATABASE_URL` in `apps/api/.env`, then restart the API.
   - Keep the new passwords out of git. A later change can turn the passwords in `.env.example` into
     placeholders. `Start-AG-Insolvency.bat` copies that file on a new PC, so that change needs a matching
     setup step.
3. **Approve creating `agi_test`**, so that the acceptance tests can be run. Once you approve, I will run
   `pnpm --filter @agi/api test:acceptance:prepare` and then `pnpm --filter @agi/api test:acceptance`.
   Nothing touches `agi` or the API on port 4100.

## Left before internal testing (around 21 December)

- Run the acceptance tests and fix what fails (AGI-019).
- Merge this branch, then add `AGI_MACHINE=development` (item 1 above).
- Decide whether the five "todo" gaps must be built before the VRC pilot on 10 January, or can be recorded
  as known exceptions. Package 01 says Product, Legal, the pilot RP and Engineering review the unresolved
  exceptions before any live case use.
- Change the database passwords (item 2 above).

## Smaller findings, not fixed

- Local document storage checks keys by folder-name prefix. A key could reach a sibling folder whose name
  starts with "vault". Keys are made by the server, so the risk is low, but the check should compare whole
  folder names.
- An invitation pre-approved by an RP whose access is later revoked: AT-06 checks that it cannot give
  access without the new RP. The run will show whether the product does this today.
