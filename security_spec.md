# Security Specification — Barcito de Diana (Firestore)

## 1. Data Invariants
1. **Owner Isolation**: Every `/stores/{storeId}` document and all subcollections (`/products`, `/combos`, `/sales`, `/openTabs`, `/cashSessions`, `/cashMovements`, `/containers`, `/containerMovements`, `/customers`, `/suppliers`, `/purchases`, `/expenses`, `/stockMovements`) belong exclusively to `storeId == request.auth.uid` with verified email (`request.auth.token.email_verified == true`).
2. **Identity Integrity**: Every document must carry `ownerId == request.auth.uid`, immutable across updates (`incoming().ownerId == existing().ownerId`).
3. **Path Hardening**: All document IDs (`storeId`, `productId`, `saleId`, etc.) must satisfy `^[a-zA-Z0-9_\-]+$` and `size() <= 128`.
4. **Strict Schemas & Bounded Strings/Arrays**: No arbitrary shadow fields; all strings have explicit `.size()` bounds and arrays have `.size() <= 50`.
5. **Terminal Sale State**: Once a sale reaches `status == 'anulada'`, it cannot transition back to `'completada'`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Cross-Tenant Read**: User B (`uid_b`) requests `get /stores/uid_a/sales/sale_1`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts `create /stores/{uid}`.
3. **Identity Spoofing**: User B creates `/stores/uid_b/products/p1` with `ownerId: "uid_a"`.
4. **Shadow Field Injection**: Owner creates a product with an extra ghost field `{ isApproved: true }`.
5. **ID Poisoning**: Owner writes `/stores/{uid}/products/` with a 1500-char ID or `/../` characters.
6. **Unbounded String DoS**: Owner creates a customer with `name` of 10,000 characters.
7. **Unbounded Array DoS**: Owner creates a sale with 200 items exceeding the bounded list cap.
8. **Type Poisoning on Update**: Owner updates `priceTakeaway` to a string `"gratis"` instead of a number.
9. **Owner Mutation on Update**: Owner attempts to reassign `ownerId` during `update`.
10. **Terminal State Reversal**: Owner attempts to change a voided sale (`status: 'anulada'`) back to `'completada'`.
11. **Unauthenticated List Scrape**: Unauthenticated client executes `list` on `/stores/{uid}/customers`.
12. **PII Leak Attempt**: Different authenticated user runs `list` on `/stores/{uid}/customers`.
