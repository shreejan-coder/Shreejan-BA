import { useId, useMemo } from 'react';
import { EVENTS_META } from '../game/career';
import {
  formatRadarDistance,
  getRadarNorthPosition,
  projectWorldToHeadingUpRadar,
} from '../game/radarMath';
import { getRiverSpinePoints } from '../game/terrainHeight';
import { getAllSegments, getSampleAtS, getSegmentData } from '../game/tracks';
import type { BotStandingsEntry, EventId, SegmentId } from '../game/types';

interface UpcomingRoadMapProps {
  eventId: EventId;
  activeSegmentId: SegmentId;
  freeRoam: boolean;
  carProgressS: number;
  carX: number;
  carZ: number;
  carYaw: number;
  checkpointIndex?: number;
  nearbyStartEvent?: EventId | null;
  raceStandings?: BotStandingsEntry[];
  compact?: boolean;
}

const DEFAULT_RADAR_SIZE = 176;
const COMPACT_RADAR_SIZE = 88;
// Only ~180m local neighborhood radius is visible at once (car-centered racing GPS)
const RADAR_RANGE_METERS = 180;

/**
 * Car-centered, heading-up local GPS radar minimap showing nearby terrain roads (~180m radius),
 * highlighted route line, upcoming gate/finish waypoint with edge-clamped directional chevron,
 * rotating North badge, and rival dots.
 */
export function UpcomingRoadMap({
  eventId,
  activeSegmentId,
  freeRoam,
  carX,
  carZ,
  carYaw,
  checkpointIndex = 0,
  nearbyStartEvent = null,
  raceStandings = [],
  compact = false,
}: UpcomingRoadMapProps) {
  const RADAR_SIZE = compact ? COMPACT_RADAR_SIZE : DEFAULT_RADAR_SIZE;
  const RADAR_CENTER = RADAR_SIZE / 2;
  const RADAR_RADIUS = compact ? 39 : 79;
  const NORTH_RING_RADIUS = compact ? 41 : 81;
  const PX_PER_METER = RADAR_RADIUS / RADAR_RANGE_METERS;
  const clipId = useId();

  const { riverWorldPath, segmentPaths, eventCheckpoints, freeRoamStartPoints } = useMemo(() => {
    const riverPts = getRiverSpinePoints();
    const riverWorldPath = riverPts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.z.toFixed(1)}`)
      .join(' ');

    // Higher-resolution spline sampling (~16m steps) so tight hairpins curve smoothly when zoomed in
    const segmentPaths = getAllSegments().map((seg) => {
      const step = Math.max(1, Math.floor(seg.samples.length / 220));
      const pts: string[] = [];
      for (let i = 0; i < seg.samples.length; i += step) {
        const p = seg.samples[i].point;
        pts.push(`${pts.length === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.z.toFixed(1)}`);
      }
      const last = seg.samples[seg.samples.length - 1].point;
      pts.push(`L${last.x.toFixed(1)},${last.z.toFixed(1)}`);
      return {
        id: seg.id,
        d: pts.join(' '),
        color: seg.routeColor,
        isConnector: Boolean(seg.isConnector),
      };
    });

    const activeTrack = getSegmentData(eventId);
    const eventCheckpoints = activeTrack.checkpoints.map((cp, idx) => {
      const samp = getSampleAtS(activeTrack, cp.s);
      return {
        wx: samp.point.x,
        wz: samp.point.z,
        isFinish: idx === activeTrack.checkpoints.length - 1,
      };
    });

    const freeRoamStartPoints = EVENTS_META.map((ev) => {
      const seg = getSegmentData(ev.id);
      const startPt = seg.samples[0].point;
      return {
        id: ev.id,
        name: ev.name,
        color: seg.routeColor,
        wx: startPt.x,
        wz: startPt.z,
      };
    });

    return {
      riverWorldPath,
      segmentPaths,
      eventCheckpoints,
      freeRoamStartPoints,
    };
  }, [eventId]);

  // Rotate SVG world by +carYawDeg so car forward (-Z at yaw=0) points straight UP (-Y)
  const worldRotateDeg = (carYaw * 180) / Math.PI;
  const worldTransform = `translate(${RADAR_CENTER}, ${RADAR_CENTER}) scale(${PX_PER_METER.toFixed(5)}) rotate(${worldRotateDeg.toFixed(2)}) translate(${(-carX).toFixed(2)}, ${(-carZ).toFixed(2)})`;

  const northPos = getRadarNorthPosition(carYaw, RADAR_CENTER, RADAR_CENTER, NORTH_RING_RADIUS);

  // Determine active target waypoint (next gate / finish in timed mode, or current/nearby stage in free roam)
  const nextCheckpointIdx = Math.min(
    Math.max(0, checkpointIndex),
    Math.max(0, eventCheckpoints.length - 1)
  );
  const nextCheckpoint = !freeRoam ? eventCheckpoints[nextCheckpointIdx] ?? null : null;
  const nextTargetProjected = nextCheckpoint
    ? projectWorldToHeadingUpRadar({
        wx: nextCheckpoint.wx,
        wz: nextCheckpoint.wz,
        carX,
        carZ,
        carYaw,
        centerX: RADAR_CENTER,
        centerY: RADAR_CENTER,
        radarRadiusPx: RADAR_RADIUS,
        radarRangeMeters: RADAR_RANGE_METERS,
        clampInsetPx: 8,
      })
    : null;

  // In timed mode show stage leg or distance to Finish (never GATE); in Free Roam show road/nearby start
  const activeStageSeg = getSegmentData(activeSegmentId);
  let targetLabel = activeStageSeg.name.toUpperCase();
  if (!freeRoam && nextTargetProjected && nextCheckpoint) {
    targetLabel = nextCheckpoint.isFinish
      ? `FINISH · ${formatRadarDistance(nextTargetProjected.distMeters)}`
      : `${activeStageSeg.name.toUpperCase()} · ${formatRadarDistance(nextTargetProjected.distMeters)}`;
  } else if (freeRoam && nearbyStartEvent) {
    const nearMeta = EVENTS_META.find((e) => e.id === nearbyStartEvent);
    if (nearMeta) {
      targetLabel = `${nearMeta.name.toUpperCase()} START`;
    }
  }

  return (
    <div
      className="relative flex flex-col items-center select-none"
      aria-label="Live car-centered GPS radar"
      data-testid="hud-minimap"
    >
      <div
        className="relative rounded-full p-1 border-2 border-stone-500/80 shadow-xl"
        style={{
          width: `${RADAR_SIZE + 8}px`,
          height: `${RADAR_SIZE + 8}px`,
          backgroundColor: 'rgba(14, 15, 18, 0.92)',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.6), inset 0 0 18px rgba(0, 0, 0, 0.65)',
        }}
      >
        <svg
          width={RADAR_SIZE}
          height={RADAR_SIZE}
          viewBox={`0 0 ${RADAR_SIZE} ${RADAR_SIZE}`}
          aria-hidden="true"
        >
          <defs>
            <clipPath id={clipId}>
              <circle cx={RADAR_CENTER} cy={RADAR_CENTER} r={RADAR_RADIUS} />
            </clipPath>
          </defs>

          {/* Radar dark ground base */}
          <circle cx={RADAR_CENTER} cy={RADAR_CENTER} r={RADAR_RADIUS} fill="#16191d" />

          {/* Clipped local world geometry (only ~180m radius shown) */}
          <g clipPath={`url(#${clipId})`}>
            {/* Subtle range rings */}
            <circle
              cx={RADAR_CENTER}
              cy={RADAR_CENTER}
              r={RADAR_RADIUS * 0.52}
              fill="none"
              stroke="rgba(255, 255, 255, 0.06)"
              strokeWidth="1"
              strokeDasharray="3 4"
            />
            <circle
              cx={RADAR_CENTER}
              cy={RADAR_CENTER}
              r={RADAR_RADIUS * 0.88}
              fill="none"
              stroke="rgba(255, 255, 255, 0.05)"
              strokeWidth="1"
            />

            {/* Forward GPS view cone ahead of player */}
            <path
              d={`M ${RADAR_CENTER} ${RADAR_CENTER} L ${(RADAR_CENTER - 32).toFixed(1)} ${(RADAR_CENTER - 68).toFixed(1)} A 75 75 0 0 1 ${(RADAR_CENTER + 32).toFixed(1)} ${(RADAR_CENTER - 68).toFixed(1)} Z`}
              fill="rgba(250, 204, 21, 0.07)"
            />

            {/* Heading-up translated & scaled local world */}
            <g transform={worldTransform}>
              {/* Himalayan river in world meters */}
              <path
                d={riverWorldPath}
                fill="none"
                stroke="#185e6f"
                strokeWidth="26"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.72"
              />

              {/* Non-active connecting roads: dark casing + subtle grey road deck */}
              {segmentPaths
                .filter(
                  (seg) =>
                    !(seg.id === activeSegmentId || (!freeRoam && seg.id === eventId))
                )
                .map((seg) => (
                  <g key={seg.id}>
                    <path
                      d={seg.d}
                      fill="none"
                      stroke="#0a0b0d"
                      strokeWidth={seg.isConnector ? 12 : 14}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d={seg.d}
                      fill="none"
                      stroke="#4b515a"
                      strokeWidth={seg.isConnector ? 6.5 : 8}
                      strokeDasharray={seg.isConnector ? '14 10' : undefined}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                ))}

              {/* Active GPS route on top: dark border casing + bold luminous route line */}
              {segmentPaths
                .filter(
                  (seg) =>
                    seg.id === activeSegmentId || (!freeRoam && seg.id === eventId)
                )
                .map((seg) => {
                  const routeGlowColor = freeRoam ? seg.color : '#facc15';
                  return (
                    <g key={seg.id}>
                      <path
                        d={seg.d}
                        fill="none"
                        stroke="#090a0c"
                        strokeWidth="17"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        d={seg.d}
                        fill="none"
                        stroke={routeGlowColor}
                        strokeWidth="10"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </g>
                  );
                })}
            </g>

            {/* Free Roam stage start markers inside radar range */}
            {freeRoam &&
              freeRoamStartPoints.map((st) => {
                const proj = projectWorldToHeadingUpRadar({
                  wx: st.wx,
                  wz: st.wz,
                  carX,
                  carZ,
                  carYaw,
                  centerX: RADAR_CENTER,
                  centerY: RADAR_CENTER,
                  radarRadiusPx: RADAR_RADIUS,
                  radarRangeMeters: RADAR_RANGE_METERS,
                });
                if (!proj.isInside) return null;
                return (
                  <g key={st.id} transform={`translate(${proj.x.toFixed(1)}, ${proj.y.toFixed(1)})`}>
                    <circle r="5" fill={st.color} stroke="#0f172a" strokeWidth="1.5" />
                    <circle r="2" fill="#ffffff" />
                  </g>
                );
              })}

            {/* Checkpoints in local range (timed race) */}
            {!freeRoam &&
              eventCheckpoints.map((cp, idx) => {
                if (idx < nextCheckpointIdx) return null;
                const proj = projectWorldToHeadingUpRadar({
                  wx: cp.wx,
                  wz: cp.wz,
                  carX,
                  carZ,
                  carYaw,
                  centerX: RADAR_CENTER,
                  centerY: RADAR_CENTER,
                  radarRadiusPx: RADAR_RADIUS,
                  radarRangeMeters: RADAR_RANGE_METERS,
                });
                if (!proj.isInside) return null;
                const isNext = idx === nextCheckpointIdx;
                return (
                  <g key={idx} transform={`translate(${proj.x.toFixed(1)}, ${proj.y.toFixed(1)})`}>
                    {isNext && (
                      <circle
                        r="8"
                        fill={cp.isFinish ? 'rgba(239,68,68,0.28)' : 'rgba(250,204,21,0.28)'}
                      />
                    )}
                    <circle
                      r={cp.isFinish ? 4.8 : isNext ? 4.2 : 2.6}
                      fill={cp.isFinish ? '#ef4444' : isNext ? '#fef08a' : '#d6d3d1'}
                      stroke="#111827"
                      strokeWidth="1.2"
                    />
                  </g>
                );
              })}

            {/* Bot rivals inside radar range (or edge tick if nearby ahead/behind) */}
            {!freeRoam &&
              raceStandings
                .filter((entry) => !entry.isPlayer)
                .map((bot) => {
                  const proj = projectWorldToHeadingUpRadar({
                    wx: bot.x,
                    wz: bot.z,
                    carX,
                    carZ,
                    carYaw,
                    centerX: RADAR_CENTER,
                    centerY: RADAR_CENTER,
                    radarRadiusPx: RADAR_RADIUS,
                    radarRangeMeters: RADAR_RANGE_METERS,
                    clampInsetPx: 5,
                  });
                  if (proj.isInside) {
                    return (
                      <circle
                        key={bot.id}
                        cx={proj.x}
                        cy={proj.y}
                        r={3.5}
                        fill="#fb923c"
                        stroke="#111216"
                        strokeWidth="1.2"
                      />
                    );
                  }
                  if (proj.distMeters <= RADAR_RANGE_METERS * 1.9) {
                    return (
                      <circle
                        key={bot.id}
                        cx={proj.clampedX}
                        cy={proj.clampedY}
                        r={2.5}
                        fill="#fb923c"
                        opacity="0.72"
                      />
                    );
                  }
                  return null;
                })}

            {/* Rim-clamped waypoint chevron when next gate / finish is beyond radar range */}
            {!freeRoam &&
              nextTargetProjected &&
              !nextTargetProjected.isInside &&
              nextCheckpoint && (
                <g
                  transform={`translate(${nextTargetProjected.clampedX.toFixed(1)}, ${nextTargetProjected.clampedY.toFixed(1)}) rotate(${nextTargetProjected.arrowAngleDeg.toFixed(1)})`}
                >
                  <polygon
                    points="0,-6.5 -4.8,4 0,1.6 4.8,4"
                    fill={nextCheckpoint.isFinish ? '#ef4444' : '#facc15'}
                    stroke="#090a0c"
                    strokeWidth="1.2"
                  />
                </g>
              )}

            {/* Center Player GPS Arrow (always fixed heading UP) */}
            <g transform={`translate(${RADAR_CENTER}, ${RADAR_CENTER})`}>
              <polygon
                points="0,-8.5 -5.6,5.8 0,3 5.6,5.8"
                fill="#ffffff"
                stroke="#0f172a"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
            </g>
          </g>

          {/* Outer inner-bezel ring */}
          <circle
            cx={RADAR_CENTER}
            cy={RADAR_CENTER}
            r={RADAR_RADIUS}
            fill="none"
            stroke="rgba(255, 255, 255, 0.14)"
            strokeWidth="1.2"
          />

          {/* Rotating North (N) compass indicator on outer rim */}
          <g transform={`translate(${northPos.x.toFixed(1)}, ${northPos.y.toFixed(1)})`}>
            <circle r="7.5" fill="#dc2626" stroke="#18181b" strokeWidth="1.4" />
            <text
              x="0"
              y="0.8"
              textAnchor="middle"
              dominantBaseline="central"
              fill="#ffffff"
              fontSize="8.5"
              fontWeight="800"
              fontFamily="Futura, 'Century Gothic', 'Avenir Next', sans-serif"
            >
              N
            </text>
          </g>
        </svg>
      </div>

      {/* Compact GPS target / segment readout tucked below the circular bezel */}
      <div
        data-testid="hud-minimap-caption"
        className="-mt-2.5 z-10 rounded-full border border-stone-600/80 px-2.5 py-0.5 font-display text-[10px] font-extrabold tracking-wider uppercase text-amber-300 tabular-nums shadow"
        style={{ backgroundColor: 'rgba(18, 19, 22, 0.95)' }}
      >
        {targetLabel}
      </div>
    </div>
  );
}
