# Supabase migration result

Production switched to Supabase Free on 2026-12-31 at 12:41 UTC (20:41 Asia/Taipei). Project: `kshkshnxtpeoetldkzgp`, Tokyo. The native API is `https://kshkshnxtpeoetldkzgp.supabase.co/functions/v1/classroom-api`; the website remains `https://autoanima.github.io/ClassroomAPP/`.

## Preserved data and features

The final frozen snapshot contains **4 workbooks, 45 worksheets, 39,755 rows and 1,473 file entries** (1,469 binary files and 4 Google workbooks). All 45 typed-cell SHA-256 hashes matched Supabase, and all 45 original source worksheets were checked again before activation. Every required private binary has its checksum and matching Storage object and byte size; incomplete files: **0**. New data created since the initial bulk backup is included.

Original business rules, account passwords, session signing, role permissions and current sessions are retained. The native domain is generated from the original Apps Script business code; the live original main program matched the repository version, excluding its private CONFIG. Optional Google portrait-folder and workbook imports remain available through the protected original bridge. New business records and uploads use Supabase.

## Cutover and verification

The final worker paused original app writes and hourly Google jobs, drained existing requests, copied the workbooks, imported changes, verified native contents and rechecked source contents. It then forwarded the original Apps Script API, enabled the native runtime and revoked the temporary import run in a verified database transaction. The run is marked `cutover`, with authorization revoked at `2026-12-31T12:41:19.387156Z`.

Validation passed: **135 local automated tests**, **31 cloud feature reads**, **13 existing-session/role cases**, and **4 original/new API comparisons**. Both native scheduled handlers returned HTTP 200 with `ok=true`. Service-role commits, persistent cache, stale-revision rejection and duplicate requests were verified in a rolled-back transaction. Activation failure recovery, lost activation responses and concurrent final-worker protection have automated coverage.

All app tables have RLS and deny direct anonymous/authenticated access; Storage is private. Security, performance and health checks completed with **no warning-level findings**. Native API v8 and importer v9 were deployed. Migration SQL files match hosted history.

Browser access to the local preview was declined; no visual browser test is claimed. API contracts, business-rule tests and data checks are the available verification.

## Backups and operations

Original Google workbooks, frozen final copies, original gzip archives and private settings remain preserved. Original private backup folder: https://drive.google.com/drive/folders/1g0ZVklP4YlDH3oapHBuJpteNmuy1SD0h . Do not revert to stale Google data after Supabase writes begin; restore the latest Supabase records first.

The frontend keeps existing login settings and changes known old API URLs to the native endpoint. Devices with older cached frontend code continue through the original Apps Script forwarding endpoint. See [cloud operations](../docs/supabase-operations.md) for maintenance and recovery.
