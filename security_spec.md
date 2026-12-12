# Security Specification & Red-Team Verification

## 1. Data Invariants
1. Every `monitors/{monitorId}` document belongs strictly to `ownerId == request.auth.uid`, and only verified accounts (`request.auth.token.email_verified == true`) may read or write records.
2. Every `checkRuns/{runId}` document belongs strictly to `ownerId == request.auth.uid`. If `monitorId != 'quick-check'`, the referenced `/monitors/{monitorId}` document must exist and be owned by `request.auth.uid`.
3. `ownerId` and `createdAt` are immutable once created. `createdAt` and `updatedAt` must equal `request.time`.
4. All document IDs (`monitorId`, `runId`) must satisfy `^[a-zA-Z0-9_\-]+$` and length `<= 128`.
5. No unbounded arrays or shadow fields are permitted: `headers` and `queryParams` are capped at `<= 25` elements, string fields have strict `.size()` bounds, and `keys().hasOnly(...)` / `affectedKeys().hasOnly(...)` block unknown fields.
6. `checkRuns` records are append-only diagnostic logs (no client updates allowed; owners may delete their own history entries).

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. **Unauthenticated Read**: `GET /monitors/m1` with `auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: `CREATE /monitors/m1` with `email_verified == false` -> `PERMISSION_DENIED`.
3. **Identity Spoofing**: `CREATE /monitors/m1` with `ownerId: "victim-uid"` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: `CREATE /monitors/m1` with extra `isAdmin: true` field -> `PERMISSION_DENIED`.
5. **ID Poisoning**: `CREATE /monitors/bad..id$%` -> `PERMISSION_DENIED`.
6. **Timestamp Forgery**: `CREATE /monitors/m1` with client-supplied past `createdAt` -> `PERMISSION_DENIED`.
7. **Owner Mutation**: `UPDATE /monitors/m1` attempting to change `ownerId` -> `PERMISSION_DENIED`.
8. **CreatedAt Mutation**: `UPDATE /monitors/m1` attempting to modify `createdAt` -> `PERMISSION_DENIED`.
9. **Array Exhaustion**: `CREATE /monitors/m1` with 26 items in `headers` -> `PERMISSION_DENIED`.
10. **Oversized URL / Body**: `CREATE /monitors/m1` with 3000-char `url` -> `PERMISSION_DENIED`.
11. **Orphaned CheckRun**: `CREATE /checkRuns/r1` referencing nonexistent `monitorId: "missing-id"` -> `PERMISSION_DENIED`.
12. **Blanket List Scraping**: `LIST /monitors` without `where('ownerId', '==', uid)` -> `PERMISSION_DENIED`.
