import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const rtdbRulesPath = path.resolve(process.cwd(), 'database.rules.json');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');

test('firestore.rules enforces default-deny, email_verified, PII isolation, and strict key checks', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  assert.match(rules, /rules_version\s*=\s*'2'/);
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  assert.match(rules, /allow list:\s*if false;/);
  assert.match(rules, /allow delete:\s*if false;/);
  assert.match(rules, /isValidCareerDoc\(incoming\(\), userId\)/);
  assert.match(rules, /isValidProfileDoc\(incoming\(\), userId\)/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(/);
  assert.match(rules, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  assert.match(rules, /incoming\(\)\.updatedAt == request\.time/);
});

test('database.rules.json enforces root deny, room code regex, slot capacity, and per-uid ownership', () => {
  const raw = fs.readFileSync(rtdbRulesPath, 'utf8');
  const parsed = JSON.parse(raw) as {
    rules: {
      '.read': boolean;
      '.write': boolean;
      lobbies: Record<string, unknown>;
    };
  };
  assert.equal(parsed.rules['.read'], false);
  assert.equal(parsed.rules['.write'], false);
  assert.match(raw, /ABCDEFGHJKLMNPQRSTUVWXYZ23456789/);
  assert.match(raw, /meta\/status'\)\.val\(\) === 'waiting'/);
  assert.match(raw, /auth\.uid === \$uid/);
  assert.match(raw, /slots/);
});

test('firebase-blueprint.json matches firestore.rules paths', () => {
  const bp = JSON.parse(fs.readFileSync(blueprintPath, 'utf8')) as {
    entities: Record<string, unknown>;
    firestore: Record<string, unknown>;
  };
  assert.ok(bp.entities.UserCareer);
  assert.ok(bp.entities.UserProfile);
  assert.ok(bp.firestore['/users/{userId}/private/career']);
  assert.ok(bp.firestore['/users/{userId}/private/profile']);
});
