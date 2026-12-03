import { useMemo } from 'react';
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
  raceStandings?: BotStandingsEntry[];
}

const MAP_W = 156;
const MAP_H = 104;

function projectWorldToMap(x: number, z: number): [number, number] {
  const nx = (x + 3000) / 6000;
  const nz = (z + 2000) / 4000;
  return [
    Math.max(4, Math.min(MAP_W - 4, nx * MAP_W)),
    Math.max(4, Math.min(MAP_H - 4, nz * MAP_H)),
  ];
}

/**
 * Live highlands minimap generated strictly from the actual playable 6km x 4km spline
 * coordinates, river spine, stage checkpoints, and live player position/heading.
 */
export function UpcomingRoadMap({
  eventId,
  activeSegmentId,
  freeRoam,
  carX,
  carZ,
  carYaw,
  raceStandings = [],
}: UpcomingRoadMapProps) {
  const { riverPath, segmentPaths, checkpoints } = useMemo(() => {
    const riverPts = getRiverSpinePoints();
    const rD = riverPts
      .map((p, idx) => {
        const [sx, sy] = projectWorldToMap(p.x, p.z);
        return `${idx === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`;
      })
      .join(' ');

    const segs = getAllSegments().map((seg) => {
      const step = Math.max(1, Math.floor(seg.samples.length / 42));
      const pts: string[] = [];
      for (let i = 0; i < seg.samples.length; i += step) {
        const p = seg.samples[i].point;
        const [sx, sy] = projectWorldToMap(p.x, p.z);
        pts.push(`${pts.length === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`);
      }
      const last = seg.samples[seg.samples.length - 1].point;
      const [lx, ly] = projectWorldToMap(last.x, last.z);
      pts.push(`L${lx.toFixed(1)},${ly.toFixed(1)}`);
      return {
        id: seg.id,
        d: pts.join(' '),
        color: seg.routeColor,
        isConnector: Boolean(seg.isConnector),
      };
    });

    const activeTrack = getSegmentData(eventId);
    const cps = activeTrack.checkpoints.map((cp, idx) => {
      const samp = getSampleAtS(activeTrack, cp.s);
      const [cx, cy] = projectWorldToMap(samp.point.x, samp.point.z);
      return {
        x: cx,
        y: cy,
        isFinish: idx === activeTrack.checkpoints.length - 1,
      };
    });

    return { riverPath: rD, segmentPaths: segs, checkpoints: cps };
  }, [eventId]);

  const [px, py] = projectWorldToMap(carX, carZ);
  // Car yaw=0 faces -Z (up on map), increasing yaw turns left (-X)
  const deg = (-carYaw * 180) / Math.PI;

  return (
    <div
      className="rounded-md border border-stone-600/60 p-1.5"
      style={{ backgroundColor: 'rgba(20, 19, 17, 0.88)' }}
      aria-label="Live Nepal Highlands minimap"
      data-testid="hud-minimap"
    >
      <svg width={MAP_W} height={MAP_H} viewBox={`0 0 ${MAP_W} ${MAP_H}`} aria-hidden="true">
        <rect
          x="0"
          y="0"
          width={MAP_W}
          height={MAP_H}
          rx="4"
          fill="#1b1916"
        />
        {/* Turquoise river spine */}
        <path
          d={riverPath}
          fill="none"
          stroke="#1d6c7d"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.7"
        />

        {/* Connected road segments from live spline geometry */}
        {segmentPaths.map((seg) => {
          const isCurrent = seg.id === activeSegmentId || (!freeRoam && seg.id === eventId);
          return (
            <path
              key={seg.id}
              d={seg.d}
              fill="none"
              stroke={seg.color}
              strokeWidth={isCurrent ? 2.6 : seg.isConnector ? 1.5 : 1.9}
              strokeDasharray={seg.isConnector ? '3 2' : undefined}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={isCurrent ? 1 : 0.52}
            />
          );
        })}

        {/* Active stage checkpoints (timed mode) */}
        {!freeRoam &&
          checkpoints.map((cp, idx) => (
            <circle
              key={idx}
              cx={cp.x}
              cy={cp.y}
              r={cp.isFinish ? 2.8 : 1.7}
              fill={cp.isFinish ? '#ef4444' : '#fef3c7'}
              stroke="#18181b"
              strokeWidth="0.7"
            />
          ))}

        {/* Bot rival dots (timed race mode) */}
        {!freeRoam &&
          raceStandings
            .filter((entry) => !entry.isPlayer)
            .map((bot) => {
              const [bx, by] = projectWorldToMap(bot.x, bot.z);
              return (
                <circle
                  key={bot.id}
                  cx={bx}
                  cy={by}
                  r={2.2}
                  fill="#fb923c"
                  stroke="#18181b"
                  strokeWidth="0.7"
                />
              );
            })}

        {/* Live player directional marker */}
        <g transform={`translate(${px.toFixed(1)}, ${py.toFixed(1)}) rotate(${deg.toFixed(1)})`}>
          <polygon
            points="0,-5.5 -3.6,4 3.6,4"
            fill="#ffffff"
            stroke="#18181b"
            strokeWidth="1.1"
          />
        </g>
      </svg>
    </div>
  );
}
