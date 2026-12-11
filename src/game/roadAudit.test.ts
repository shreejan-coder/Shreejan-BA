import assert from 'node:assert/strict';
import test from 'node:test';
import { auditAllRoadsAndChunks } from './roadAudit';
import { getAllSegments, getSegmentData } from './tracks';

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

test('all 5 road corridors never pinch or overlap each other outside shared endpoints', () => {
  const segs = getAllSegments();
  const overlaps: string[] = [];
  for (let a = 0; a < segs.length; a++) {
    for (let b = a; b < segs.length; b++) {
      const sa = segs[a];
      const sb = segs[b];
      for (let i = 0; i < sa.samples.length; i += 2) {
        const p1 = sa.samples[i];
        for (let j = a === b ? i + 20 : 0; j < sb.samples.length; j += 2) {
          const p2 = sb.samples[j];
          const dXZ = Math.hypot(p1.point.x - p2.point.x, p1.point.z - p2.point.z);
          const minClear = (p1.width + p2.width) * 0.5 + 4.8;
          if (dXZ < minClear) {
            const isSharedEndpoint =
              a !== b &&
              (p1.s < 25 || p1.s > sa.totalLength - 25) &&
              (p2.s < 25 || p2.s > sb.totalLength - 25);
            if (!isSharedEndpoint) {
              overlaps.push(
                `${sa.id}@${p1.s.toFixed(1)} vs ${sb.id}@${p2.s.toFixed(1)} (dXZ=${dXZ.toFixed(2)}m)`
              );
            }
          }
        }
      }
    }
  }
  assert.equal(overlaps.length, 0, `Unexpected road overlaps: ${overlaps.slice(0, 5).join('; ')}`);
});

test('all 4 road segment junctions match endpoint widths, surfaces, and collinear tangents with zero V-wedge gap', () => {
  const ridge = getSegmentData('ridge_road');
  const rain = getSegmentData('after_the_rain');
  const wind = getSegmentData('wind_valley');
  const connS = getSegmentData('connector_south');
  const connN = getSegmentData('connector_north');

  const pairs = [
    {
      label: 'Bhaktapur end -> connector_south start',
      a: ridge.samples[ridge.samples.length - 1],
      b: connS.samples[0],
    },
    {
      label: 'Pokhara end -> connector_south end',
      a: rain.samples[rain.samples.length - 1],
      b: connS.samples[connS.samples.length - 1],
    },
    {
      label: 'Mustang end -> connector_north start',
      a: wind.samples[wind.samples.length - 1],
      b: connN.samples[0],
    },
    {
      label: 'Pokhara start -> connector_north end',
      a: rain.samples[0],
      b: connN.samples[connN.samples.length - 1],
    },
  ];

  for (const { label, a, b } of pairs) {
    const posGap = Math.hypot(a.point.x - b.point.x, a.point.y - b.point.y, a.point.z - b.point.z);
    assert.ok(posGap < 0.05, `${label}: position gap ${posGap.toFixed(3)}m`);
    assert.ok(Math.abs(a.width - b.width) < 0.05, `${label}: width mismatch ${a.width} vs ${b.width}`);
    assert.equal(a.surface, b.surface, `${label}: surface mismatch ${a.surface} vs ${b.surface}`);
    const dotRight = Math.abs(a.right.x * b.right.x + a.right.z * b.right.z);
    assert.ok(dotRight > 0.999, `${label}: horizontal edge kink dotRight=${dotRight.toFixed(6)}`);
  }
});

