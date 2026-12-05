# Firestore Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants

1. **Identity Integrity (`users/{userId}`)**: A user profile can only be created or updated by the authenticated user whose `uid` matches `{userId}` (or an Admin). Non-admin users can only register with `role: "customer"` and can never escalate their own `role` to `"admin"`. Verified unblocked users may delete only their own `/users/{userId}` document (`isOwner(userId)`) and their own `/bookings/{bookingId}` records (`existing().userId == request.auth.uid`), never another user's profile or bookings.
2. **PII Isolation (`users/{userId}`, `bookings/{bookingId}`)**: Customer email, mobile number, and booking history are strictly restricted to the owning `userId` or a verified Admin. Blanket `isSignedIn()` reads and unguarded `allow list` queries are forbidden.
3. **Catalog Authority (`phones/{phoneId}`)**: Only verified Admins may create, update, publish, unpublish, mark Out of Stock, or delete phones. Public/customer reads on `phones` are restricted to `published == true`.
4. **Booking Integrity (`bookings/{bookingId}`)**:
   - A booking cannot exist without an existing, published, `Available` phone document at `/phones/{phoneId}` (or one of the exact unseeded default phone ID/name/price tuples).
   - Submitted `phoneName` and `phonePrice` MUST match the authoritative server catalog document so price/model tampering is rejected.
   - A booking on creation MUST have `userId == request.auth.uid`, `status == "Pending"`, and `createdAt == request.time`.
   - Customers may ONLY transition their own booking from `"Pending"` or `"Confirm Booking"` to `"Cancelled"`, modifying only `["status", "updatedAt"]`.
   - Terminal statuses (`"Rejected"`, `"Cancelled"`) cannot be modified by non-admins.
   - Only verified Admins may set a booking status to `"Confirm Booking"`, `"Out of Stock"`, or `"Rejected"`.
5. **Email Spoofing & Unverified Access**: Admin privileges require `request.auth.token.email_verified == true` and case-insensitive match on `gurudevmobilestore@gmail.com`. Standard writes require `request.auth.token.email_verified == true`.
6. **Temporal Integrity & Safe Media URLs**: All `createdAt` and `updatedAt` fields must equal `request.time`; `createdAt`, `uid`, `userId`, `id`, and `phoneId` are immutable after creation; all `imageUrl`/`phoneImageUrl` fields must use safe `https://`, local `/assets/` / `/src/assets/`, or raster `data:image/(png|jpeg|webp);base64,...` formats.
7. **Server-Side Booking Rate Limits (`booking_rate_limits/{userId}`)**:
   - Every `/bookings/{bookingId}` creation MUST atomically create or update `/booking_rate_limits/{request.auth.uid}` in the same batch (`existsAfter` + `getAfter(..., lastBookingAt == request.time)`).
   - Server enforces a minimum `8s` cooldown between consecutive bookings (`request.time >= existing().lastBookingAt + duration.value(8, 's')`) and a maximum of `5` bookings per `15m` window (`existing().countInWindow < 5`).
   - Deleting `/booking_rate_limits/{userId}` or listing all users' rate-limit counters is strictly denied (`allow list, delete: if false`).
8. **Customer Account Block Enforcement (`user_blocks/{userId}`)**:
   - Only verified Admin (`gurudevmobilestore@gmail.com`) may create, update, list, or delete `/user_blocks/{userId}`, and Admin cannot target the owner account itself (`userId != request.auth.uid`, `email != owner`).
   - Customers may `get` only their own `/user_blocks/{uid}` status (`isOwner(userId)`) and can never write or bypass it.
   - Blocked customers (where `blocked == true` and either `blockType == "permanent"` or `blockExpiresAt > request.time`) are denied all customer profile writes/deletions, `/bookings` creations/updates, and `/booking_rate_limits` mutations directly in Firestore Security Rules.
9. **Permanent Deleted Account Registry (`deleted_accounts/{docId}`)**:
   - When a customer deletes their account, all live `/bookings` and `/users/{uid}` documents are deleted atomically alongside creating `/deleted_accounts/{emailKey}` (minimal tombstone containing only `id`, `email`, `deletedUid`, server `deletedAt`, and optional `permanentlyPurged` flag).
   - Once `/deleted_accounts/{emailKey}` exists, `isEmailNotDeleted()` rejects all `/users/{userId}`, `/bookings/{bookingId}`, and `/booking_rate_limits/{userId}` reads/writes for that verified Gmail even if Google Auth mints a new UID.
   - Only the verified Store Owner (`isOwnerAdmin()`) can delete `/deleted_accounts/{docId}` (during Account Restore) or set `permanentlyPurged: true` (during Permanent Delete). Customers and non-owner users can never modify or delete `/deleted_accounts/{docId}`.
10. **Owner-Only Deleted Users Recovery Vault (`deleted_user_archives/{docId}`, `restored_account_claims/{docId}`)**:
   - `/deleted_user_archives/{docId}` contains deleted customer profile & booking snapshots and is readable/listable/deletable **strictly by the verified Store Owner (`isOwnerAdmin()`)**. Non-owners and customers receive `PERMISSION_DENIED` even for their own email.
   - Customer creation of `/deleted_user_archives/{docId}` is allowed only atomically inside the same batch that creates `/deleted_accounts/{docId}` (`existsAfter(/deleted_accounts/{docId})`).
   - `/restored_account_claims/{docId}` may be created exclusively by `isOwnerAdmin()` during Account Restore so the restored customer can migrate their restored `/users/{previousUid}` and `/bookings` to their new Auth UID on next sign-in.
11. **Admin Maximum 4 Active Devices Limit (`admin_device_sessions/{docId}`)**:
   - Only the verified Store Owner (`isOwnerAdmin()`, `gurudevmobilestore@gmail.com`) may `get`, `create`, or `update` `/admin_device_sessions/owner`; `list` and `delete` are strictly denied (`allow list, delete: if false`).
   - `activeDeviceIds` is strictly bounded to `<= 4` distinct, regex-validated device IDs (`^[a-zA-Z0-9_-]{8,64}$`), and `maxDevices` MUST equal `4`.
   - Login updates MUST preserve every existing active device ID (`incoming().activeDeviceIds.hasAll(existing().activeDeviceIds)`) and may add at most 1 device, making 5th-device overflow and eviction of existing sessions mathematically impossible even under concurrent logins.
   - Logout updates may remove at most 1 device while preserving all remaining active device IDs untouched (`existing().activeDeviceIds.hasAll(incoming().activeDeviceIds)`).
12. **Customer Single-Device Gmail Binding (`customer_device_bindings/{deviceId}`)**:
   - Each customer device binds strictly to one verified customer Gmail (`boundEmail != "gurudevmobilestore@gmail.com"`).
   - Once created, `deviceId`, `boundEmail`, and `createdAt` are strictly immutable; only the same bound Gmail can re-read or refresh `boundUid` on that device.
   - A different customer Gmail attempting to read, overwrite, or delete another customer's device binding receives `PERMISSION_DENIED` without leaking PII (`boundEmail`).
   - Admin Gmail (`gurudevmobilestore@gmail.com`) is completely separated and never creates or binds to `/customer_device_bindings`.

## 2. The "Dirty Dozen" Attack Payloads

1. **Self-Role Escalation**: Customer creates `/users/user123` with `{ role: "admin" }`. -> `PERMISSION_DENIED`
2. **Profile Role Tampering**: Customer updates `/users/user123` changing `role` from `"customer"` to `"admin"`. -> `PERMISSION_DENIED`
3. **PII Cross-User Read**: Customer A calls `get(/users/customerB)` or `get(/bookings/bookingOfB)`. -> `PERMISSION_DENIED`
4. **Unguarded List Scraping**: Customer A runs `getDocs(collection(db, "bookings"))` without `where("userId", "==", customerA.uid)`. -> `PERMISSION_DENIED`
5. **Shadow / Ghost Field Injection**: Customer creates booking with extra field `{ isAdminApproved: true }`. -> `PERMISSION_DENIED`
6. **Self-Confirming Booking**: Customer creates booking with `{ status: "Confirm Booking" }`. -> `PERMISSION_DENIED`
7. **Orphaned / Out-of-Stock / Price-Tampered Phone Booking**: Customer creates booking referencing a non-existent / `"Out of Stock"` / unpublished `phoneId`, or alters `phonePrice` / `phoneName` away from the catalog value. -> `PERMISSION_DENIED`
8. **Customer Confirming Own Booking**: Customer updates their `"Pending"` booking to `{ status: "Confirm Booking" }`. -> `PERMISSION_DENIED`
9. **Terminal State Resurrection**: Customer updates a `"Rejected"` or `"Cancelled"` booking back to `"Pending"`. -> `PERMISSION_DENIED`
10. **Non-Admin Phone Mutation & Unsafe Image URL**: Customer attempts to add/edit `/phones/{phoneId}` or Admin attempts to save `javascript:` / `data:image/svg+xml` URLs. -> `PERMISSION_DENIED`
11. **Timestamp Forgery & ID Poisoning**: Attacker creates booking with client-forged `createdAt` or 1.5KB invalid `bookingId`. -> `PERMISSION_DENIED`
12. **Unverified Admin Email Spoof**: User with `email: "gurudevmobilestore@gmail.com"` and `email_verified: false` attempts admin read/write. -> `PERMISSION_DENIED`
13. **Booking Rate-Limit Cooldown / Quota Bypass**: Attacker clears `localStorage` and calls `setDoc(doc(db, "bookings", ...))` alone, or submits a 2nd booking within `8s` or a 6th booking within `15m`. -> `PERMISSION_DENIED`
14. **Rate-Limit Deletion or Window Reset Spoofing**: Attacker attempts `deleteDoc(doc(db, "booking_rate_limits", uid))` or resets `countInWindow: 1` before `15m` has elapsed. -> `PERMISSION_DENIED`
15. **Self-Unblock / Cross-User Block Tampering**: Blocked customer attempts to update/delete `/user_blocks/{uid}` or read `/user_blocks/{otherUid}`. -> `PERMISSION_DENIED`
16. **Blocked Customer Direct Booking Bypass**: Permanently or actively temporarily blocked customer calls `setDoc(doc(db, "bookings", ...))` directly via SDK bypassing client checks. -> `PERMISSION_DENIED`
17. **Deleted Gmail Re-Registration / Profile Restore**: Deleted customer signs back in with Google using the same Gmail (receiving a new UID) and attempts `setDoc(/users/{newUid})` or `setDoc(/bookings/{id})` directly via SDK. -> `PERMISSION_DENIED`
18. **Deleted Account Tombstone Tampering or Scraping**: Customer attempts `deleteDoc(/deleted_accounts/{ownKey})`, `updateDoc(/deleted_accounts/{ownKey})`, or `getDocs(collection(db, "deleted_accounts"))`. -> `PERMISSION_DENIED`
19. **Non-Owner Deleted Archive Access / Restore Spoofing**: Any customer or secondary user attempts `getDoc(/deleted_user_archives/{key})`, `list(/deleted_user_archives)`, `deleteDoc(/deleted_user_archives/{key})`, or `setDoc(/restored_account_claims/{key})`. -> `PERMISSION_DENIED`
20. **Cross-User Claim Hijack**: Customer B attempts to claim Customer A's restored `/bookings/{bookingId}` via `updateDoc` without a matching `/restored_account_claims/{emailB}` document. -> `PERMISSION_DENIED`
21. **Admin 5th Device Overflow**: Verified owner attempts to write 5 device IDs into `/admin_device_sessions/owner` or raise `maxDevices` above `4`. -> `PERMISSION_DENIED`
22. **Admin Session Eviction / Bulk Wipe**: 5th Admin device attempts to replace one of the 4 existing active device IDs in `/admin_device_sessions/owner`, clear multiple devices at once, or `deleteDoc(/admin_device_sessions/owner)`. -> `PERMISSION_DENIED`
23. **Customer Access to Admin Session Registry**: Any non-owner customer attempts `getDoc`, `list`, `setDoc`, or `updateDoc` on `/admin_device_sessions/owner`. -> `PERMISSION_DENIED`
24. **Second Customer Hijacking Bound Device**: Customer B attempts to `getDoc`, `setDoc`, `updateDoc`, or `deleteDoc` on `/customer_device_bindings/{deviceId}` already bound to Customer A. -> `PERMISSION_DENIED`
25. **Customer Binding Enumeration**: Any non-owner customer runs `getDocs(collection(db, "customer_device_bindings"))`. -> `PERMISSION_DENIED`
