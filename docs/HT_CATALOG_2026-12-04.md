# HT catalog candidates

Basis: local 2237786; remote push of that checkpoint reported by Mas's handoff. No new push in this step.

Handoff reports owner-profile Chrome verification at preview 44186: 65 models, 2 existing Studio profile matches. Exact requested IDs: HT2.5-480p, HT2.5-720p, HT2.5-1080p. This step did not read user credentials or repeat the live catalog request.

Periksa Koneksi now returns and renders separate catalog-only candidates on exact match. They are not provider routing profiles, quote offers or Generate options. Missing IDs, aliases, changed case, trailing spaces and HT2.5-4k are not candidates. The raw complete catalog may still list 4k as provider-returned data; it is not a Studio choice.

Admin's reported ¥9/30 seconds for 1080p is evidence pending contract review, not a quote rule. Create/status endpoints, parameters, reference constraints, wallet endpoint, official units and exchange rate remain unverified.

Verification: 447 tests, 445 pass, 0 fail, 2 optional PostgreSQL skips. Mock Periksa Koneksi plus actual keyCheckNote renderer tested via VM; fixed GET catalog endpoint, redirect manual, zero paid calls, exact/missing/near-match tests. Existing full guard suite also passes. Log: /tmp/dstudio-ht-tests.log (not committed).

Browser screenshot/click verification of this new UI remains unverified because local browser control is unavailable. Preview 44186 was not restarted or changed in this step. No live Generate, top-up, credential reads, deployment or Aragi edits.
