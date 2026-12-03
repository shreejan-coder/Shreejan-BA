import assert from 'node:assert/strict';
import test from 'node:test';
import { auditAllRoadsAndChunks } from './roadAudit';

test('all 5 routes have zero chunk or macroMesh intrusions across roads and shoulders (desktop segs=44)', () => {
  const report = auditAllRoadsAndChunks(44);
  assert.ok(report.totalCheckedPoints > 25000, 'Expected dense full-route + shoulder coverage');
  assert.equal(
    report.intrusionCount,
    0,
    `Found ${report.intrusionCount} terrain intrusions (worst=${report.worstClearance.toFixed(
      3
    )}m): ${JSON.stringify(report.worstIssues.slice(0, 3))}`
  );
  assert.equal(
    report.macroIntrusionCount,
    0,
    `Found ${report.macroIntrusionCount} macroMesh intrusions (worst=${report.worstMacroClearance.toFixed(
      3
    )}m): ${JSON.stringify(report.worstMacroIssues.slice(0, 3))}`
  );
  assert.ok(
    report.worstMacroClearance >= 1.5,
    `Expected macroMesh >= 1.5m below every road surface, got ${report.worstMacroClearance.toFixed(
      3
    )}m`
  );
});

test('all 5 routes have zero terrain intrusions above low-quality chunk triangles (segs=32)', () => {
  const report = auditAllRoadsAndChunks(32);
  assert.equal(
    report.intrusionCount,
    0,
    `Found ${report.intrusionCount} low-quality chunk intrusions (worst=${report.worstClearance.toFixed(
      3
    )}m): ${JSON.stringify(report.worstIssues.slice(0, 3))}`
  );
});

test('bridge preserves deep river gorge clearance and flush approach joins', () => {
  const report = auditAllRoadsAndChunks(44);
  assert.ok(
    report.bridgeReport.minGorgeClearance >= 24,
    `Expected >= 24m gorge clearance under bridge, got ${report.bridgeReport.minGorgeClearance.toFixed(
      2
    )}m`
  );
  assert.ok(
    report.bridgeReport.approachStartGap < 0.25 &&
      report.bridgeReport.approachEndGap < 0.25,
    `Expected flush bridge approach joins, got start=${report.bridgeReport.approachStartGap.toFixed(
      3
    )}m end=${report.bridgeReport.approachEndGap.toFixed(3)}m`
  );
});

test('Ridge Road stacked hairpin keeps upper and lower terraces vertically separated', () => {
  const report = auditAllRoadsAndChunks(44);
  assert.ok(
    report.hairpinReport.upperLowerPairCount > 10,
    'Expected stacked upper/lower hairpin section near (-1020, 880)'
  );
  assert.ok(
    report.hairpinReport.minVerticalSeparation >= 6.0,
    `Expected >= 6.0m vertical separation between hairpin levels, got ${report.hairpinReport.minVerticalSeparation.toFixed(
      2
    )}m`
  );
});
