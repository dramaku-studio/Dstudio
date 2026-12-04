# Reference upload review gate

Base d39e796. Review found Auto could select a fallback after budget failure, and generic-family Auto could still hit the old 5 MiB upload/attachment rule. Budget now runs before Auto candidate selection; UI applies the internal video budget to Route 3, S and Auto without that old per-file restriction. Audio limits remain. Duplicate image/audio upload change listeners were removed.

Offline suite: 457 tests, 455 pass, 0 fail, 2 optional PostgreSQL skips. Upload handler VM tests invoke actual sdUploadAttachments with 6,000,000+4,000,000 bytes and one 10,000,000-byte clip for both exact models and Auto, then shorten output to 29 seconds and confirm rejection without removing references. Auto budget has a server regression test. No real provider calls.

Prepared separate dummy origin: http://127.0.0.1:44189/#credentials. This process uses disposable storage and mocked catalog with external egress denied. Login uses the same dummy-only token as the earlier HT fixture (not a production credential; obtain from test operator). It does not share keys or data with 44186/44188. Health verified paidCallsEnabled:false.

Actual HTTP upload+inspect passed: A-15s-6MB.mp4 = 6,000,000 bytes / 15 seconds; B-15s-4MB.mp4 = 4,000,000 / 15 seconds; C-30s-10MB.mp4 = 10,000,000 / 30 seconds. These generated fixture assets are already in the dummy library. Disk files and a 10,000,001-byte rejection fixture are in /tmp/dstudio-reference-fixtures; none are committed.

Browser review still required, on the owner-approved Chrome profile when unlocked:
1. Login on 44189; Periksa Koneksi for dummy key. Open Buat Video; choose exact Route 3 or S, reference mode and 30-second output.
2. Select A and B from Library (or upload the files); verify 30/30 seconds and 10/10 MB. Shorten output and verify clear rejection while both attachments remain.
3. Remove those attachments manually, select C; verify a single clip above 5 MiB is accepted up to the combined budget. Check the +1-byte fixture is refused for attachment.
4. Repeat model changes and Auto if offered. Auto is covered by source/VM tests but may not be offered in this deliberately locked preview; do not enable a route to expose it.
5. Generate must remain disabled. No quote/paid test, public reference upload, provider call or top-up.

No browser click/screenshot verification claimed in this checkpoint. Preview 44186 and 44188 were not restarted. No push/deploy. Production contracts and paid gate remain pending as described in RELEASE_RUNBOOK.md.
