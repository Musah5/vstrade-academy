# Security Summary

This pass reviewed all client input paths, uploaded/stored media handling, CSV and text exports, authentication/passcode cooldown enforcement, route parsing for `Taahoomaa38@.`, and Firestore isolation rules across the VRSTRADE web application.

### Reviewed Files
- `firestore.rules`
- `src/firebase.ts`
- `src/App.tsx`
- `src/utils/format.ts`
- `src/utils/avatar.ts`
- `src/utils/image.ts`
- `src/utils/rateLimit.ts`
- `src/components/StaffPasscodeGate.tsx`
- `src/components/AuthSplitModal.tsx`
- `src/components/StudentDashboard.tsx`
- `src/components/AdminPortal.tsx`
- `src/components/admin/AdminOperationsPanel.tsx`
- `src/components/admin/AdminLedgerDesk.tsx`
- `src/components/admin/AdminSettingsPanel.tsx`
- `src/components/Header.tsx`
- `src/components/HelpDeskDrawer.tsx`
- `src/index.css`

### Issues Resolved

| Risk Area | File(s) Updated | Root Cause Found | Fix Applied |
| :--- | :--- | :--- | :--- |
| **CSV Formula Injection** | `src/utils/format.ts` (`downloadCsv`) | User-supplied strings (names, emails, references) starting with `=`, `+`, `-`, `@`, `\t`, or `\r` were written directly into exported CSV cells in `AdminLedgerDesk` and `AdminSettingsPanel`. | Added prefix neutralization (`'`) on any string matching `/^\s*[=+\-@\t\r]/`, stripped null bytes, and escaped `\r` alongside `,`, `"`, and `\n`. |
| **Ephemeral Cooldown & Brute-Force Risk** | `src/utils/rateLimit.ts`, `src/components/StaffPasscodeGate.tsx`, `src/components/AuthSplitModal.tsx`, `src/components/StudentDashboard.tsx` | Passcode throttling was stored only in React memory (cleared on refresh) with a 5-attempt / 30s limit, while sign-in failures and certificate code lookups had no persisted cooldown. | Implemented `localStorage`-persisted rate limiting (`2` wrong attempts -> `5`-minute cooldown with live countdown), disabling verification and passcode reset during active lockouts across page refreshes. |
| **Unvalidated Avatar / Receipt / Slide Data URLs** | `src/utils/avatar.ts`, `src/utils/image.ts`, `src/utils/format.ts`, `src/components/AdminPortal.tsx`, `src/components/StudentDashboard.tsx`, `src/components/admin/AdminOperationsPanel.tsx` | Stored `localStorage` avatars, uploaded receipt payloads, and slide URLs lacked strict raster/PDF header and protocol verification before rendering in `<img>`, `<iframe>`, or download links. | Enforced `isSafeImageDataUrl`, `safeReceiptUrl`, MIME-type/size checks (blocking `image/svg+xml` and oversized files), sandboxed PDF iframe rendering, and strict `https://` validation for hero slides and profile photos. |
| **Control-Character / Multi-Line Summary Forgery** | `src/utils/format.ts` (`sanitizeSummaryField`), `src/components/AdminPortal.tsx`, `src/components/admin/AdminOperationsPanel.tsx` | User-submitted strings with newline or control characters could break line structure in exported admin summaries and shared staff tasks. | Sanitized all dynamic fields via `sanitizeSummaryField` before joining text lines. |
| **Mobile & iOS Safe-Area / Zoom Issues** | `src/index.css`, `src/components/Header.tsx`, `src/components/HelpDeskDrawer.tsx`, `src/App.tsx` | Fixed bottom bar height (`h-14`) combined with `pb-[env(safe-area-inset-bottom)]` compressed iPhone home-indicator tabs; small inputs triggered iOS Safari zoom; horizontal overflow could wobble sticky headers. | Switched bottom nav to `min-h-[3.5rem]` + inner `h-14`, added `overflow-x: clip` and `touch-action: manipulation`, added iOS `16px` input guard, and added `env(safe-area-inset-bottom)` clearance on footer and Help Desk FAB. |

### Safeguards Verified
- **Role & Data Isolation (`firestore.rules`)**: Verified default-deny rules, `email_verified == true` requirement, strict `ownerUid` scoping for students/users, single-claim staff invite provisioning, and terminal state locking on approved/completed records.
- **No Exposed Secrets**: Confirmed no private credentials or passcodes exist in source code; `StaffPasscodeGate` uses per-user salted SHA-256 hashes stored locally per authenticated device after Firebase account verification.
- **Dependency Check (`bun audit`)**: Audited project lockfile dependencies; only transitive gRPC advisory notices under Node server libraries exist (`@grpc/grpc-js` inside Firebase compat), with no browser runtime code affected.

---

## PoC Verification

### 1. CSV Formula Injection Neutralization (`downloadCsv`)
- **Scenario**: An enrollment name or Free Guide lead contains `=CMD|'/C calc'!A0` or `\t+SUM(1,1)`.
- **Traced Flow**: `AdminLedgerDesk` / `AdminSettingsPanel` calls `downloadCsv(...)` -> `esc()` in `src/utils/format.ts` tests `typeof v === 'number'` (false for strings), strips `\0`, matches `/^\s*[=+\-@\t\r]/`, prepends `'`, producing `"'=CMD|'/C calc'!A0"`, and quotes cells containing commas, quotes, or line breaks.
- **Outcome**: Opening the CSV in Excel or Google Sheets renders the literal text instead of executing a formula.

### 2. Persisted 2-Attempt / 5-Minute Cooldown Against Refresh Bypass
- **Scenario**: An authenticated user enters a wrong passcode twice in `StaffPasscodeGate` (or two invalid Certificate Access Codes in `StudentDashboard`), then immediately refreshes the browser or clicks **Reset Passcode**.
- **Traced Flow**:
  1. Attempt 1 calls `recordFailedAttempt('staff_gate_<uid>')` -> stores `{ attempts: 1, lockedUntil: 0 }` in `localStorage` and shows `1 attempt remaining before a 5-minute cooldown`.
  2. Attempt 2 calls `recordFailedAttempt` -> reaches `MAX_FAILED_ATTEMPTS` (`2`), writes `{ attempts: 2, lockedUntil: now + 300000 }` to `localStorage`, locks inputs/submit/Reset Passcode, and starts a 1-second `readRateLimit` countdown.
  3. On page reload (`useEffect` mount), `readRateLimit` reads `lockedUntil` from `localStorage`, sees `now < lockedUntil`, restores the remaining `MM:SS` countdown, and rejects unlock/reset attempts until the 5-minute window expires.
- **Outcome**: Refreshing or toggling reset cannot bypass the 5-minute cooldown.

### 3. Untrusted Avatar & Receipt Payload Blocking
- **Scenario**: A tampered `localStorage` entry sets `vrs-user-avatar-<uid>` to `data:image/svg+xml;base64,...` or `javascript:alert(1)`, or a receipt record contains a non-image/non-PDF payload.
- **Traced Flow**: `loadStoredAvatar()` and `useUserAvatar` validate values through `isSafeImageDataUrl(..., 240_000)` (`^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$`). Non-matching strings return `''` and fall back to initials. Receipt modals in `StudentDashboard` and `AdminPortal` pass `receiptModalSrc` / `receiptPreview` through `safeReceiptUrl()`, blocking unrecognized schemes and rendering PDFs inside a sandboxed `<iframe>`.
- **Outcome**: Untrusted URIs and SVG payloads are rejected cleanly without rendering into the DOM.
