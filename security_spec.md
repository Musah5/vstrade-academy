# VRSTRADE Trading Academy — Security Specification

## 1. Architecture & Authentication Model
1. **Zero Google OAuth / Popup Dependencies:** All `signInWithPopup`, `GoogleAuthProvider`, and hardcoded owner email gates (`ADMIN_EMAIL`) are removed so public students, staff, and the owner can authenticate directly across desktop, iOS, and Android browsers without external OAuth popups.
2. **Public Member & Student Authentication (`/memberAccounts/{accountKey}` & `/students/{studentId}`):**
   - Public members register with Full Name, Email and/or WhatsApp/Phone, and Password (minimum 6 characters). Passwords are stored strictly as salted SHA-256 hex digests (`passSalt` + `passHash`), never plaintext.
   - Members sign in via Email/Phone + Password or via Owner-issued `Student ID + Access Code`.
   - Failed sign-ins on the member modal enforce a **2 failed attempts → 5-minute cooldown** lockout.
3. **Hidden Unified Operations Terminal (`#/vrs-terminal`):**
   - The terminal renders a single unified login form (`Staff ID` + `Password`) with no visual distinction, tabs, or hints indicating a separate admin mode.
   - Blank `Staff ID` + password verified against the salted SHA-256 owner master digest unlocks the full Owner Dashboard (no plaintext master secret is stored in the bundle or URL).
   - Non-empty `Staff ID` validates against `/staffAccounts/{staffId}` (salted SHA-256 `passSalt` + `passHash` and `active == true`), unlocking only assigned `/staffTasks` and explicitly granted `perms` (`approvals`, `usdt`, `managed`, `support`, `news`) — never `hero`, `promotions`, `staff`, or `settings`.
   - Failed terminal login attempts enforce a **2 failed attempts → 5-minute cooldown** lockout.
4. **Cross-Device Firestore Schema & Payload Enforcement (`firestore.rules`):**
   - Because the static GitHub Pages client operates without Firebase Google Authentication, cross-device `onSnapshot` sync and writes are protected at the Firestore Rules layer via strict field allow-lists (`hasOnly` / `hasAll`), regex ID validation (`^[a-zA-Z0-9_-]+$`), arithmetic consistency on USDT totals (`total ≈ amount * rate`), immutable identity/timestamp anchors (`createdAt == request.time`, `updatedAt == request.time`), and bounded payload/array sizes.

## 2. Safeguarded Failure Modes
- **ID & Path Poisoning:** Rejected if document IDs or `staffId`/`uid` contain slashes, whitespace, or exceed 128 characters.
- **Unbounded Document Exhaustion:** Receipts (`<= 550 KB`), thumbnails (`<= 90 KB`), images (`<= 350 KB`), text messages, and arrays (`log <= 300`, `history <= 60`, `replies <= 50`) are capped in Firestore Rules.
- **Plaintext Credential Exposure:** `memberAccounts` and `staffAccounts` enforce hex SHA-256 digest format (`^[a-fA-F0-9]+$`) and minimum 16-char salt lengths (`passSalt`), blocking plaintext password storage.
- **Deactivated Staff Access:** Deactivated `staffAccounts` (`active == false`) are blocked at terminal login and unsubscribed immediately by real-time `onSnapshot` listeners.
