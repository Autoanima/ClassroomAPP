# Supabase migration checkpoint

Production has NOT been switched. GitHub main and the original Apps Script deployment remain authoritative. Do not enable app_runtime_state.active until the following gates pass.

Project: kshkshnxtpeoetldkzgp (Free, Tokyo). Original bulk import: 44 worksheets / 39,520 rows, 1,442 binary files and 4 Google workbooks. All 44 original worksheet archives are in private Storage. Storage object sizes match the file manifest; database was approximately 40 MB. Google private backup folder: https://drive.google.com/drive/folders/1g0ZVklP4YlDH3oapHBuJpteNmuy1SD0h

18 major cloud reads passed; 126 local tests passed at this checkpoint. These do not constitute complete end-to-end parity. Browser access to the local preview origin was declined. Do not work around that denial. The preview server was stopped, its temporary authorization revoked, and its credential file removed.

## Blocking work

- Implement durable CacheService semantics. runtime.mjs currently uses a request-local Map. Arena readiness/progress, homework reminder throttling, and selection caches must persist across requests. The empty CLI-created persistent_runtime_cache migration is reserved for this work. Cache-only progress updates should not invalidate the entire classroom revision; protect readiness with cache key revisions so simultaneous readiness cannot stall a match. Test two separate requests and concurrent updates.
- Export surviving non-derivable arena readiness/progress caches during the final source snapshot. Derived caches can be recomputed.
- FinalSyncGoogle.gs must drain pre-existing Apps Script requests before making frozen copies (up to the Apps Script execution limit). Its current immediate-copy implementation is not sufficient for a guaranteed final cutover. Add a scheduled drain phase, maintenance expiry checks, and safe abort restoration.
- Deploy and verify the newly authored Google bridge and final-sync helpers. They have not been installed in Apps Script. Preserve the live CONFIG block; never commit credentials. The original deployment remains v81.
- Re-deploy the latest native modules after completing these gates; cloud API version 5 predates the latest local code. Cloud importer version 5 supports final snapshot verification.
- Run expanded VerifyGoogle.gs (now 30+ read/image checks), native write/CAS tests under service_role with rollback, permissions tests, and optional Drive/workbook import checks.
- Complete final table hash checks and file synchronization under the maintenance gate, then activate native runtime, forward old clients through Apps Script, and only then change config.js and publish main. config.js still points at Google intentionally.
- Reconcile local migration filenames with the hosted migration history before future CLI push. Some initial draft filenames differ from hosted timestamps. Preserve all SQL and do not blindly reapply them.

## Cutover safeguards

All app tables have RLS enabled and anonymous/authenticated table access revoked. Storage is private. Server credentials are never in frontend configuration. Preserve existing session signing secret and ID salt. FinalSyncGoogle has start/continue/activate/abort functions but is not ready to run until its drain phase is implemented. Native staging requests simulate domain mutations without saving them. Hourly duty and cadre cron jobs are installed but dispatch does nothing while runtime.active is false.

The temporary import authorization is limited in time. Check migration_runs expiry before continuing. Private settings and source backups remain in Google Drive. Keep the source site usable until all gates pass.
