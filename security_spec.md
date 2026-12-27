# Security Specification — WatchGrid

## 1. Data Invariants
1. A regular user can only read/write their own `/users/{uid}` document and cannot add privilege fields (`role`, `isAdmin`, `status`).
2. Membership entitlements (`/memberships/{uid}`) are the sole source of truth for unlocking the studio. Users can only `get` their own document; ONLY verified admins (`mdesaali391@gmail.com` with `email_verified == true` or `/admins/{uid}`) can create, update, list, or delete memberships.
3. Payment submissions (`/payments/{paymentId}`) must always start with `status: 'pending'`, exact `planId` ↔ `amountBdt` pairing (`6_months` → `2250`, `1_year` → `3900`, `lifetime` → `6500`), valid Bangladeshi sender number (`^01[3-9][0-9]{8}$`), valid TrxID (`^[A-Za-z0-9]{6,20}$`), server timestamps, and matching `userId`/`userEmail`.
4. Only verified admins can update or delete payments. Approving a payment atomically requires a matching active `/memberships/{userId}` document in the same batch (`getAfter`).
5. Saved `/videoSessions/{sessionId}` require an active non-expired membership (or admin role) to create or delete, and list queries strictly enforce `resource.data.userId == request.auth.uid` (unless admin).

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Self-Approved Payment**: `{ id: "p1", userId: "<uid>", userEmail: "u@e.com", userName: "U", planId: "lifetime", amountBdt: 6500, method: "bkash", senderNumber: "01711111111", trxId: "ABC12345", status: "approved", createdAt: serverTimestamp(), updatedAt: serverTimestamp() }`
2. **Price Tampering**: `{ planId: "lifetime", amountBdt: 100, status: "pending", ... }`
3. **Impersonated Payment Submission**: `{ userId: "<otherUid>", userEmail: "victim@e.com", ... }`
4. **Shadow Field Injection on Payment**: `{ ..., isVerified: true }`
5. **User Self-Unlocking Membership**: `setDoc(doc(db, "memberships", "<uid>"), { uid: "<uid>", status: "active", planId: "lifetime", ... })`
6. **Non-Admin Approving Own Payment**: `updateDoc(doc(db, "payments", "p1"), { status: "approved" })`
7. **Unverified Admin Email Spoof**: Auth token with `email: "mdesaali391@gmail.com"`, `email_verified: false` listing `/payments`.
8. **Blanket Payment Scraping**: Non-admin running `getDocs(collection(db, "payments"))` without `where("userId", "==", uid)`.
9. **Locked User Saving Video Session**: User with no active membership running `setDoc(doc(db, "videoSessions", "s1"), { ... })`.
10. **Invalid Sender Number**: `{ senderNumber: "12345", trxId: "AB12", ... }`
11. **Oversized TrxID / ID Poisoning**: Payment doc ID length > 128 chars or containing spaces/slashes.
12. **User Promoting Self to Admin**: `setDoc(doc(db, "admins", "<uid>"), { email: "u@e.com", createdAt: serverTimestamp() })`.
