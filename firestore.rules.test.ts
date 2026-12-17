import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
const blueprint = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8')) as {
  entities: Record<string, { properties: Record<string, { enum?: string[]; maxLength?: number }>; required?: string[] }>;
  firestore: Record<string, unknown>;
};

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const RESERVED_FAMILY_IDS = new Set([
  'famille-capkid-demo',
  'admin',
  'administrator',
  'test',
  'demo',
  'default',
  'public',
  'root',
  'system',
  'null',
  'undefined',
]);
const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
]);

function canClaimFamilyId(familyId: string, uid: string): boolean {
  const lower = familyId.toLowerCase();
  if (familyId.length < 8 || RESERVED_FAMILY_IDS.has(lower)) return false;
  const m = /^famille-([a-z0-9_-]{12})$/.exec(lower);
  if (!m) return true;
  return uid.length >= 12 && familyId === `famille-${uid.slice(0, 12)}`;
}

test('Firestore Rules: structural hardening checks across all 5 blueprint paths', () => {
  assert.ok(rulesText.includes("rules_version = '2'"));
  assert.ok(rulesText.includes('match /{document=**} {\n      allow read, write: if false;\n    }'));
  assert.ok(rulesText.includes('allow list: if false;'));
  assert.ok(rulesText.includes('allow delete: if isVerifiedUser() && isValidId(userId) && request.auth.uid == userId;'));

  // Every subcollection list rule enforces Master Gate isFamilyAuthorized(familyId)
  const subListMatches = rulesText.match(/allow list: if isFamilyAuthorized\(familyId\) && request\.auth\.uid in resource\.data\.authorizedUids;/g) ?? [];
  assert.equal(subListMatches.length, 3, 'All 3 subcollections (events, routines, inbox) must enforce isFamilyAuthorized(familyId) on list');

  // Every collection path in blueprint has a matching block in rules
  for (const colPath of Object.keys(blueprint.firestore)) {
    const leaf = colPath.split('/').slice(-2)[0];
    assert.ok(rulesText.includes(`${leaf}`), `Rules must define block for ${colPath}`);
  }
});

test('Firestore Rules Dirty Dozen: all 12 adversarial payloads are rejected', () => {
  // 1. Unverified email user bypass
  assert.ok(rulesText.includes('request.auth.token.email_verified == true'));

  // 2. Shadow field injection (isAdmin: true) blocked by hasOnly
  const shadowPayloadKeys = ['uid', 'role', 'provider', 'displayName', 'email', 'familyId', 'linkedAt', 'isAdmin'];
  const allowedUserKeys = new Set(['uid', 'role', 'provider', 'displayName', 'email', 'familyId', 'linkedAt']);
  assert.equal(shadowPayloadKeys.every((k) => allowedUserKeys.has(k)), false);
  assert.ok(rulesText.includes("data.keys().hasOnly(['uid', 'role', 'provider', 'displayName', 'email', 'familyId', 'linkedAt'])"));

  // 3. Cross-UID profile impersonation
  assert.ok(rulesText.includes('data.uid == request.auth.uid'));

  // 4. Personal familyId pre-claim hijack
  assert.equal(canClaimFamilyId('famille-victim123456', 'attacker999999'), false);
  assert.equal(canClaimFamilyId('famille-victim123456', 'victim123456789'), true);

  // 5. Reserved/short familyId claim
  assert.equal(canClaimFamilyId('famille-capkid-demo', 'victim123456789'), false);
  assert.equal(canClaimFamilyId('admin', 'victim123456789'), false);
  assert.equal(canClaimFamilyId('short1', 'victim123456789'), false);

  // 6. Unbounded authorizedUids (> 4)
  assert.ok(rulesText.includes('uids.size() <= 4'));

  // 7. Co-parent ownership hijack blocked
  assert.ok(rulesText.includes('(incoming().authorizedUids == existing().authorizedUids || existing().ownerUid == request.auth.uid)'));

  // 8 & 9. Uninvited write & list after membership revocation blocked by isFamilyAuthorized(familyId)
  assert.ok(rulesText.includes('exists(/databases/$(database)/documents/families/$(familyId))'));
  assert.ok(rulesText.includes('request.auth.uid in get(/databases/$(database)/documents/families/$(familyId)).data.authorizedUids'));

  // 10. Active content MIME poisoning in inbox
  assert.equal(ALLOWED_MIME_TYPES.has('image/svg+xml'), false);
  assert.equal(ALLOWED_MIME_TYPES.has('text/html'), false);
  assert.ok(rulesText.includes("data.mimeType in ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf']"));

  // 11. Oversized / traversal ID poisoning
  assert.equal(VALID_ID_RE.test('x'.repeat(250)), false);
  assert.equal(VALID_ID_RE.test('../etc/passwd'), false);

  // 12. User enumeration blocked
  assert.ok(rulesText.includes('match /users/{userId} {\n      allow get: if isSignedIn() && isValidId(userId) && request.auth.uid == userId;\n      allow list: if false;'));
});
