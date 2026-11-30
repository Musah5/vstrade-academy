# VRSTRADE Trading Academy — Security Specification (Phase 0)

## 1. Data Invariants
1. **Identity Integrity & Strict Data Isolation:** Every user-owned document (`users/{uid}`, `enrollments/{id}`, `usdtOrders/{id}`, `managedRequests/{uid}`, `tickets/{id}`, `reviews/{id}`, `leads/{id}`) MUST bind `ownerUid == request.auth.uid` (or doc ID `== request.auth.uid`) on creation and keep it immutable on updates. Cross-user reads/lists are blocked, and email-based claiming on `enrollments` is restricted strictly to offline `source == 'manual'` records.
2. **Email Verification Gate:** All authenticated writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Zero Plaintext Secrets & Strict Staff RBAC vs. Full Admin Override:**
   - Owner Admin (`isAdmin()`, verified `musahsafarawu6@gmail.com`) retains unrestricted full access (`get`, `list`, `create`, `update`, `delete`) across all collections to manage pricing, channels, approvals, portfolios, users, and overrides.
   - Staff credentials (`/staffAccounts/{staffId}`) can ONLY be created, updated, reset, activated/deactivated, listed, or deleted by `isAdmin()`. Passwords are stored exclusively as salted SHA-256 hex digests (`passSalt` + `passHash`), never plaintext. Single-document `get` by exact `staffId` verifies credentials and live `active` status.
   - Google-invited staff roles are provisioned strictly via owner-created `/staffInvites/{inviteId}` and claimed once atomically into `/staff/{uid}` with validated permission keys (`approvals`, `usdt`, `managed`, `support`, `news`, `settings`).
   - Non-admin staff can only toggle `done`/`updatedAt` on their assigned `/staffTasks/{taskId}` (blocking deactivated Staff IDs via `get(/staffAccounts/$(existing().assigneeStaffId)).data.active == true`) and cannot create/delete other staff or modify `ADMIN_EMAIL`.
4. **Certificate Print Limit Enforcement:** Students can preview and update their certificate display name ONLY while `printsUsed == 0`. Each download must atomically set `printsUsed == existing().printsUsed + 1` up to `3`, lock `certLockedName` on `printsUsed == 1`, and remain immutable for `certLockedName` thereafter.
5. **Terminal State Locking & Financial Proof Integrity:**
   - Approved enrollments (`status == 'approved'`) cannot be modified or deleted by students, and `approvals` staff cannot delete approved enrollments or tamper with receipts/identity fields.
   - USDT orders enforce total arithmetic consistency (`total ≈ amount * rate`), require a valid receiving/deposit wallet and payout on sells, require proof (`receipt` or `txn`) on creation, lock `completed`/`declined` orders against non-admin edits, and restrict `usdt` staff updates to `['status', 'eta', 'updatedAt']`.
   - Managed requests enforce proof on `'proof_submitted'`, lock `'approved'` requests against client or staff tampering, and restrict `managed` staff updates to `['status', 'paymentStatus', 'updatedAt']` prior to approval.
   - Closed support tickets cannot be modified by students.
6. **Temporal & Payload Bounds:** All `createdAt` and `updatedAt` fields must equal `request.time` via `serverTimestamp()`. All strings, IDs, amounts, and bounded arrays enforce strict range and `.size()` constraints to prevent 1 MB document poisoning.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)
1. **Shadow Admin Privilege Escalation:** Creating `/staff/{uid}` directly without a matching active unclaimed `/staffInvites/{inviteId}` for `request.auth.token.email`, or injecting unknown keys into `perms`.
2. **Unverified Email Admin Spoof:** Request with matching admin email claim where `request.auth.token.email_verified == false`.
3. **Enrollment Self-Approval or Email-Claim Hijack:** Student creates `/enrollments/{id}` with `status: 'approved'`, updates `status` from `'pending'` to `'approved'`, or attempts to read/claim an `online` enrollment by matching another user's email.
4. **Student Credential Forgery:** Student attempts to create `/students/VRS-2026-0001` directly to grant themselves certificate/testimony eligibility.
5. **Certificate Print Limit Bypass:** Student attempts to set `printsUsed: 0` or `printsUsed: 1` when `existing().printsUsed == 3`, or modifies `certLockedName` when `existing().printsUsed > 0`.
6. **Cross-Tenant PII Read:** Authenticated User B attempts `get` or `list` on `/users/{userA}`, `/enrollments`, `/usdtOrders`, `/managedRequests`, or `/tickets` belonging to User A.
7. **Staff Scope Tampering:** A `usdt` staff member attempts to alter `amount`, `rate`, `total`, `wallet`, or `payout` on a `usdtOrders` doc, or a `managed` staff member alters `capital` or `receipt` on `managedRequests`.
8. **ID Poisoning Attack:** Document creation with a 300-character ID or path-traversal/special characters (`../admin`).
9. **Client-Forged Timestamp / Arithmetic Spoof:** Creating an enrollment with backdated `createdAt`, or creating a USDT order where `total` does not match `amount * rate`.
10. **Terminal State Re-Open by Non-Admin:** Student or staff attempts to edit or delete an already `'approved'` enrollment/managed request or `'completed'`/`'declined'` USDT order.
11. **Unbounded Payload Exhaustion:** Submitting `receipt` > 550,000 chars, `amountGHS` > 10,000,000,000, or `message` > 2,000 chars.
12. **Fake Published Review / Unbacked Proof Status:** Student creates `/reviews/{id}` directly with `status: 'published'`, or submits `'pending'`/`'proof_submitted'` status without attaching a receipt or transaction reference.
