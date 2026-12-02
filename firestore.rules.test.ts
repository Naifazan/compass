// Verification reference for the Dirty Dozen Firestore security invariants.
// Run against the Firebase Emulator Suite (`@firebase/rules-unit-testing`) when testing locally.
export const DIRTY_DOZEN_ASSERTIONS = [
  'Unauthenticated access to /users/{uid}/savedNotes/{id} must fail with PERMISSION_DENIED',
  'Unverified email_verified=false token must fail on all writes',
  'Cross-user uid mismatch on create/read/list must fail with PERMISSION_DENIED',
  'Self-assigned Owner role on /users/{uid} create must fail with PERMISSION_DENIED',
  'Ghost/shadow field injection must fail via keys().hasOnly() check',
  'Document IDs failing ^[a-zA-Z0-9_\\-]+$ or exceeding 128 chars must fail via isValidId()',
  'Strings exceeding blueprint maxLength (e.g. note > 4000) must fail',
  'Arrays exceeding 10 elements on GrantNote.tags must fail',
  'Client-supplied timestamps not equal to request.time must fail',
  'Cross-user read on /users/{uid}/private/{docId} must fail',
  'Updates modifying immutable uid or createdAt must fail',
  'Updates to Archived GrantNote without admin status must fail',
] as const;
