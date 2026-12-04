# Dramasaku integration checkpoint — 4 December 2026

Status: tested local checkpoints, NOT live-ready. No paid provider requests, user key reads, top-ups, service deployment or changes to the original checkout/44186 preview.

## Git and delivery

- Local branch: `codex/dramasaku-p0-catalog`.
- Destination: `dramaku-studio/Dstudio`, `sync/aragi-e7a3b729`.
- Remote re-read via GitHub GET ref: `d6ee4ce18c3bbc282096e0b066cf780374e37080`.
- `38c3234`: anti-blank/key save feedback, stale estimates and refresh dedup, catalog visibility separate from dispatch permission.
- `a36ff56`: single Dashboard Admin, Hubmodel only, fail-closed wallet and retired Lanchi B filtering.
- `0abf660`: durable received image results and ambiguous submission handling.
- This checkpoint additionally retires GET local balance/pricing/routing endpoints in team mode and prevents key save from waiting for catalog lookup when group is omitted.
- GitHub read access works. CLI HTTPS push has no authenticated credential helper; integration write returned `403 Resource not accessible by integration`. No ref updates. Do not retry writes or seek another route around this denial. Owner must establish authorized repository write access; never request a token in chat.
- Before any future push, re-read/fetch destination and verify ancestry, then use fast-forward only. Inspect workflows again; no force push or deployment.

## Implemented and verified

A. Key list, session and navigation no longer wait for legacy credit sync. Save success is separate from catalog verification. Bounded API timeout, no automatic POST retry, refresh dedup/stale-response protection and the Motion paint recursion fix are included. Catalog visibility, exact Studio match and payable model lists are separate.

B. Standard `console:start` and direct console entry use `internalTeam:true`: one Dashboard Admin with Hubmodel key setup and CNY wallet status. Old provider/routing/allocation/top-up/reconciliation screens are hidden and their write routes rejected. Old balance/pricing/routing reads are also rejected. Legacy read-only audit/history and stored data remain. Legacy modules/DOM IDs and an explicit constructor compatibility mode remain for fixture coverage; this is not deletion of the old ledger architecture.

C. Unknown official wallet is `balance:null`, `checkedAt:null`, never a fabricated zero. Normal startup rejects paid Video/Motion/Image/Voice/Workflow requests on the server, with a deny transport as a second guard. Old price estimates cannot authorize paid work. Neither offline flags nor local credit writes unlock this policy.

Received image output is saved privately before gallery persistence. Gallery failure retains a recoverable result; startup, periodic local maintenance and history reload recover it with `generatedJobId` dedup and idempotent settlement. Timeout/5xx or invalid successful provider output retain an ambiguous hold without resubmission. Failure before the durable journal can be written is reported separately; a process crash in that window cannot recover bytes and must never trigger a resend. No historical lost output is fabricated.

D. Lanchi B is removed from new team catalogs and rejected in new video draft input; history remains. New offered 480p/720p models are not guessed or enabled. Old blanket price/spec card text is suppressed in team mode pending exact contract confirmation.

## Verification

Final command (environment contains no production credentials):

```
env -i PATH="$PATH" TMPDIR=/tmp STUDIO_OFFLINE=1 DRAMASAKU_INTEGRATION_TEST=0 NODE_OPTIONS=--require=/tmp/dstudio-offline-guard.cjs npm --userconfig=/dev/null --cache=/tmp/dstudio-integration-npm-cache test
```

The temporary guard allows loopback and rejects external network requests. Full suite: **445 tests, 443 pass, 0 fail, 2 optional PostgreSQL skips**. Final log is outside the repo at `/tmp/dstudio-final-offline.log`. `git diff --check` passed.

| Path | Result and evidence |
| --- | --- |
| Save key/catalog/navigation | PASS fixture tests for save success/refresh failure, unauthorized, duplicate, hung requests, stale response, catalog visibility; no paid request |
| Dashboard wallet/generate lock | PASS HTTP tests: anonymous denied, Hubmodel key accepted, other provider rejected, old credit writes/reads rejected, six paid entry points rejected, outbound submit counter zero |
| Video quote/hold/task/result/settlement | PASS existing synthetic engine/HTTP/ledger suites, including duplicate, insufficient funding, result recovery and settlement tests; these exercise legacy accounting and do not prove the new real-wallet contract |
| Image result recovery | PASS HTTP user entry: one mocked submission, injected gallery index failure, 202 pending, history reload restores exactly one asset; charged once. Durable restart/concurrent recovery tests also pass |
| Ambiguous image submit | PASS: timeout leaves one pending hold and `submission_unknown`; no resend |
| Browser smoke | Earlier fixture 44187: login, dummy key save/check, navigation and selected model responsive; disabled Generate and wallet status visible. Final visual recheck BLOCKED: local browser access became unavailable. Final text/CSS and recovery UI are not visually reverified |
| Real Hubmodel wallet/price/paid job | NOT TESTED; no real key or paid endpoint used |

## Remaining work and external evidence required

1. Official wallet read endpoint, authorization, currency/unit and distinction from token/key quota. Public docs checked read-only at https://huatianli.cc/docs/; no wallet contract confirmed. https://huatianli.cc/api/pricing could not be read by the web tool. Do not infer absence of an endpoint from that failure.
2. Exact catalog ID + official route/pricing unit + key access + duration/aspect/resolution/reference/prompt contracts for S and Route 3. Public docs now list different exact IDs; no alias substitution is safe. Owner's earlier 65-model preview observation is not a fresh production verification.
3. Owner awaits Hubmodel admin reply for offered 花田里 2.5-720p/480p. Reported offers and image/audio counts are not implemented contracts; 30-second semantics and 480p limits remain unknown. No external contact by this agent.
4. Implement the real CNY quote snapshot, wallet reservation/concurrency and official receipt-based settlement once the read/price/receipt contracts are confirmed. Existing legacy invoice/measurement accounting is preserved for history and tests; it is NOT the required verified CNY billing implementation. The image recovery patch preserves legacy settlement semantics only; requestHash is not claimed as an official invoice.
5. Rerun browser smoke after access returns, including recovery messaging, final Dashboard visibility, model reload and pending requests. Then owner tests real key/catalog; live remains locked until wallet/pricing are verified and owner authorizes one paid job.
6. Push tested commits only after the owner resolves repository write authorization. Windows pulls after remote SHA verification. No service restart/deploy is part of this checkpoint.

## Working copy

Use the existing `dramasaku-integration` worktree listed by `git worktree list`; do not recreate/apply patches twice. The original `work/github-repos/Dstudio` dirty files remain untouched. Fixture data, credentials, logs and archives are not staged or committed. No cleanup of user data is authorized.
