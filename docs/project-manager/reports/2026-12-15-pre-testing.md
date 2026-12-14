# Ready for internal testing? Report of 15 December 2026

Pre-testing work approved by the owner on 14 December 2026, for internal testing on a synthetic case around
21 December. All of it is on branch `claude/pre-testing-b40bdb`, pushed to GitHub, **not merged**. Plan
items `pm-web-build`, `pm-acceptance-tests` and `pm-live-switches`; register AGI-018, AGI-019, AGI-021,
AGI-036 and AGI-037.

## What passes

- **Web build (AGI-018): fixed.** The type error in `PeopleTab.tsx` is fixed. `pnpm typecheck` and the full
  `pnpm build` pass for the API and for the web app (18 pages).
- **Acceptance tests AT-01 to AT-06 (AGI-019): 33 pass, 0 fail, 5 "todo".** They were run on 15 December
  against a separate test database, `agi_test`, which you approved. Each test opens its own new synthetic
  case and works through the real API, the way the screens do: invitations, register, notice, votes,
  minutes, hearings, handover. AT-06 also backs up `agi_test` with `pg_dump` and restores it into
  `agi_restore_test`, which is dropped afterwards. It then checks that roles, document hashes, audit chains,
  ballots and delivery records come back unchanged, and that the database protections still apply. The
  live `agi` database, the API on port 4100 and the `.env` files were not touched. How to run them:
  `apps/api/test/acceptance/README.md`.
- **Unit tests: 274 pass.** That is 32 more than before, covering parts that had no tests: email (headers,
  letters, .eml files), the document vault (storage, malware test file, hashes, file names), sign-in and
  maker/checker rules, invitations after a handover, the model resolution plan, the director's guide, the
  corporate directory and the plan file.
- **Test switches (AGI-021, AGI-037): guard built.** A new setting, `AGI_MACHINE`, says what kind of machine
  this is. One-click test sign-in (`DEV_AUTH`), made-up CoC rules (`COC_SYNTHETIC_RULES`) and confirming
  outcomes under them (`COC_ALLOW_TEST_CONFIRM`) now work only with `AGI_MACHINE=development`. If any of
  them is on and the machine is not marked as development, the API refuses to start and names the switch.
  This has 7 tests, and the README explains the setting.

## Fixed because a test found it

- **Invitations after a change of RP (found by AT-06).** Before the fix, the outgoing RP could approve an
  invitation in advance. If the RP was then replaced and their access revoked, the invited person could
  still accept later and get access at once. Now that pre-approval stands only while the professional who
  gave it still holds the appointment on the case. Otherwise the person's access waits for the new RP's
  approval, and the audit trail notes that the pre-approval lapsed. This has 2 unit tests, and AT-06
  checks it end to end.

## Steps of the specification the product cannot do yet ("todo")

These show up as "todo" in every run. Package 01 says Product, Legal, the pilot RP and Engineering review
the unresolved exceptions before any live case use.

1. **Case search (AT-01).** There is no case search yet, so nothing can leak through one.
2. **Recording a recusal (AT-03).** The quorum rule allows for recusals, but no screen or API records one.
3. **A vote with an unresolved denominator (AT-03).** An approved register always adds up to 100%, so this
   case cannot arise through the API to show that it blocks the result. While the window is open, the
   result is blocked, and that is tested.
4. **The meeting-provider adapter (AT-05).** Links to Zoom or Teams are typed in by hand today, so a
   provisioning timeout cannot be simulated. The manual fallback is tested and passes.
5. **Reassigning open actions (AT-06).** An action's owner cannot be changed. After a handover, the new RP
   sees the outgoing RP's open actions and can complete or drop them, but cannot move them to someone else.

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
   - The acceptance tests take their connection from the same `.env`, so they keep working after the
     change.
3. **Merge the branch.** Merges stay with you.

## Left before internal testing (around 21 December)

- Merge this branch, then add `AGI_MACHINE=development` (item 1 above).
- Decide whether the five "todo" gaps must be built before the VRC pilot on 10 January, or can be recorded
  as known exceptions. Recusal and reassigning actions are the ones a pilot meeting or handover is most
  likely to need.
- Change the database passwords (item 2 above).
- Run the acceptance tests again after the merge and before each test round:
  `pnpm --filter @agi/api test:acceptance:prepare`, then `pnpm --filter @agi/api test:acceptance`. The
  run takes about 2 minutes on this laptop while the library downloads are running.

## Smaller findings, not fixed

- Local document storage checks keys by folder-name prefix. A key could reach a sibling folder whose name
  starts with "vault". Keys are made by the server, so the risk is low, but the check should compare whole
  folder names.
- `agi_test` is still on the laptop's PostgreSQL, holding only made-up data. You can drop it at any time;
  the prepare command makes it again.
