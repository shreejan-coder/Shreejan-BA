import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  type FieldValue,
} from 'firebase/firestore';
import {
  getFirebaseDb,
  handleFirestoreError,
  OperationType,
} from '../firebase/client';
import {
  createDefaultCareerState,
  loadCareerState,
} from './career';
import { GLB_CAR_SPEC_BY_ID, isValidGlbCarId } from './glbCarCatalog';
import { PROGRESSION_CONFIG } from './progressionConfig';
import type { CareerState, EventId, GlbCarId, RaceResultRecord } from './types';

export interface CloudCareerSnapshot {
  career: CareerState;
  guestMigrated: boolean;
  createdAtValue: unknown;
  exists: boolean;
}

const VALID_EVENTS: EventId[] = ['ridge_road', 'after_the_rain', 'wind_valley'];
const MAX_RACE_RESULTS = 30;
const MAX_AWARDED_RUN_IDS = 40;

export function hasMeaningfulGuestProgress(career: CareerState): boolean {
  if (career.coins > PROGRESSION_CONFIG.startingCoins) return true;
  if (career.ownedCars.some((c) => c !== PROGRESSION_CONFIG.starterCarId)) return true;
  if (career.unlockedEvents.some((e) => e !== PROGRESSION_CONFIG.starterEventId)) return true;
  if (career.wonEvents.length > 0 || career.completedEvents.length > 0) return true;
  if (Object.keys(career.bestTimes).length > 0) return true;
  if (career.raceResults.length > 0 || career.awardedRunIds.length > 0) return true;
  if (career.unlockedUpgrades.length > 0 || career.firstRunCompleted) return true;
  return false;
}

/**
 * Safely merges local guest career progress with an existing cloud account career
 * without duplicating Coins or rewards for identical runIds, while preserving
 * faster personal best times and all earned car/location unlocks.
 */
export function mergeGuestCareerWithCloud(
  cloud: CareerState,
  guest: CareerState
): CareerState {
  const cloudIsPristine =
    !hasMeaningfulGuestProgress(cloud) &&
    cloud.coins === PROGRESSION_CONFIG.startingCoins &&
    cloud.ownedCars.length <= 1;

  if (cloudIsPristine) {
    return {
      ...guest,
      ownedCars: Array.from(
        new Set<GlbCarId>([PROGRESSION_CONFIG.starterCarId, ...guest.ownedCars])
      ),
      unlockedEvents: Array.from(
        new Set<EventId>([PROGRESSION_CONFIG.starterEventId, ...guest.unlockedEvents])
      ),
    };
  }

  const ownedCars = Array.from(
    new Set<GlbCarId>([
      PROGRESSION_CONFIG.starterCarId,
      ...cloud.ownedCars,
      ...guest.ownedCars,
    ])
  ).filter((c) => isValidGlbCarId(c));

  const unlockedEvents = Array.from(
    new Set<EventId>([
      PROGRESSION_CONFIG.starterEventId,
      ...cloud.unlockedEvents,
      ...guest.unlockedEvents,
    ])
  ).filter((e) => VALID_EVENTS.includes(e));

  const wonEvents = Array.from(
    new Set<EventId>([...cloud.wonEvents, ...guest.wonEvents])
  ).filter((e) => VALID_EVENTS.includes(e));

  const completedEvents = Array.from(
    new Set<EventId>([...cloud.completedEvents, ...guest.completedEvents])
  ).filter((e) => VALID_EVENTS.includes(e));

  const unlockedUpgrades = Array.from(
    new Set([...cloud.unlockedUpgrades, ...guest.unlockedUpgrades])
  ).slice(0, 2);

  const bestTimes: Partial<Record<EventId, number>> = { ...cloud.bestTimes };
  for (const ev of VALID_EVENTS) {
    const cTime = cloud.bestTimes[ev];
    const gTime = guest.bestTimes[ev];
    if (typeof gTime === 'number' && Number.isFinite(gTime) && gTime > 0) {
      if (typeof cTime !== 'number' || !Number.isFinite(cTime) || gTime < cTime) {
        bestTimes[ev] = gTime;
      }
    }
  }

  const knownRunIds = new Set<string>(cloud.awardedRunIds);
  const resultsByRunId = new Map<string, RaceResultRecord>();
  for (const rec of cloud.raceResults) {
    resultsByRunId.set(rec.runId, rec);
    knownRunIds.add(rec.runId);
  }

  let strictlyNewGuestCoins = 0;
  for (const rec of guest.raceResults) {
    if (!knownRunIds.has(rec.runId)) {
      knownRunIds.add(rec.runId);
      resultsByRunId.set(rec.runId, rec);
      if (Number.isFinite(rec.coinsAwarded) && rec.coinsAwarded > 0) {
        strictlyNewGuestCoins += Math.floor(rec.coinsAwarded);
      }
    }
  }

  for (const id of guest.awardedRunIds) {
    knownRunIds.add(id);
  }

  // Subtract price of newly-merged guest cars so spent Coins aren't double-counted
  let newGuestCarSpend = 0;
  for (const carId of guest.ownedCars) {
    if (!cloud.ownedCars.includes(carId)) {
      newGuestCarSpend += GLB_CAR_SPEC_BY_ID[carId]?.price ?? 0;
    }
  }

  let mergedCoins = cloud.coins;
  if (strictlyNewGuestCoins > 0) {
    const netUnspentFromGuestRuns = Math.max(
      0,
      strictlyNewGuestCoins - newGuestCarSpend
    );
    mergedCoins = cloud.coins + netUnspentFromGuestRuns;
  } else if (guest.raceResults.length === 0 && guest.coins > cloud.coins) {
    // Legacy guest progress without raceResults history: take higher balance safely
    mergedCoins = Math.max(cloud.coins, guest.coins);
  }

  const mergedResults = Array.from(resultsByRunId.values())
    .sort((a, b) => a.timestamp - b.timestamp)
    .slice(-MAX_RACE_RESULTS);
  const mergedAwardedIds = Array.from(knownRunIds).slice(-MAX_AWARDED_RUN_IDS);

  const selectedGlbCar = ownedCars.includes(cloud.selectedGlbCar)
    ? cloud.selectedGlbCar
    : ownedCars.includes(guest.selectedGlbCar)
      ? guest.selectedGlbCar
      : PROGRESSION_CONFIG.starterCarId;

  const selectedEvent = unlockedEvents.includes(cloud.selectedEvent)
    ? cloud.selectedEvent
    : unlockedEvents.includes(guest.selectedEvent)
      ? guest.selectedEvent
      : PROGRESSION_CONFIG.starterEventId;

  const selectedUpgrade =
    cloud.selectedUpgrade && unlockedUpgrades.includes(cloud.selectedUpgrade)
      ? cloud.selectedUpgrade
      : guest.selectedUpgrade && unlockedUpgrades.includes(guest.selectedUpgrade)
        ? guest.selectedUpgrade
        : null;

  const mergedByDifficulty: Partial<Record<'easy' | 'medium' | 'hard', EventId[]>> = {};
  for (const diff of ['easy', 'medium', 'hard'] as const) {
    const merged = Array.from(
      new Set<EventId>([
        ...(cloud.completedByDifficulty?.[diff] ?? []),
        ...(guest.completedByDifficulty?.[diff] ?? []),
      ])
    ).filter((e) => VALID_EVENTS.includes(e));
    if (merged.length > 0) mergedByDifficulty[diff] = merged;
  }
  const mergedChamps = Array.from(
    new Set([...(cloud.championshipsWon ?? []), ...(guest.championshipsWon ?? [])])
  );

  return {
    ...cloud,
    coins: Math.max(0, Math.floor(mergedCoins)),
    ownedCars,
    wonEvents,
    unlockedEvents,
    completedEvents,
    bestTimes,
    raceResults: mergedResults,
    awardedRunIds: mergedAwardedIds,
    selectedEvent,
    selectedUpgrade,
    unlockedUpgrades,
    firstRunCompleted: cloud.firstRunCompleted || guest.firstRunCompleted,
    selectedGlbCar,
    completedByDifficulty: mergedByDifficulty,
    championshipsWon: mergedChamps,
  };
}

export function parseCareerFromFirestore(data: Record<string, unknown>): CareerState {
  // Reuse the same strict sanitizing parser via an in-memory JSON wrapper
  const fakeStorage: Pick<Storage, 'getItem'> = {
    getItem: () => JSON.stringify(data),
  };
  return loadCareerState(fakeStorage);
}

export interface SerializedCareerDoc {
  uid: string;
  coins: number;
  ownedCars: GlbCarId[];
  wonEvents: EventId[];
  unlockedEvents: EventId[];
  completedEvents: EventId[];
  bestTimes: Partial<Record<EventId, number>>;
  raceResults: RaceResultRecord[];
  awardedRunIds: string[];
  selectedEvent: EventId;
  selectedUpgrade: CareerState['selectedUpgrade'];
  unlockedUpgrades: CareerState['unlockedUpgrades'];
  firstRunCompleted: boolean;
  muted: boolean;
  effectsVolume: number;
  botDifficulty: CareerState['botDifficulty'];
  timeOfDay: CareerState['timeOfDay'];
  cameraMode: CareerState['cameraMode'];
  selectedColor: CareerState['selectedColor'];
  selectedCarModel: CareerState['selectedCarModel'];
  selectedGlbCar: GlbCarId;
  completedByDifficulty: Partial<Record<'easy' | 'medium' | 'hard', EventId[]>>;
  championshipsWon: ('easy' | 'medium' | 'hard')[];
  guestMigrated: boolean;
  createdAt: unknown;
  updatedAt: FieldValue;
}

export function serializeCareerForFirestore(
  career: CareerState,
  uid: string,
  guestMigrated: boolean,
  existingCreatedAt?: unknown
): SerializedCareerDoc {
  const ownedCars = Array.from(
    new Set<GlbCarId>([PROGRESSION_CONFIG.starterCarId, ...career.ownedCars])
  ).slice(0, 7);
  const unlockedEvents = Array.from(
    new Set<EventId>([PROGRESSION_CONFIG.starterEventId, ...career.unlockedEvents])
  ).slice(0, 3);
  const selectedGlbCar = ownedCars.includes(career.selectedGlbCar)
    ? career.selectedGlbCar
    : PROGRESSION_CONFIG.starterCarId;
  const selectedEvent = unlockedEvents.includes(career.selectedEvent)
    ? career.selectedEvent
    : PROGRESSION_CONFIG.starterEventId;

  const cleanBestTimes: Partial<Record<EventId, number>> = {};
  for (const ev of VALID_EVENTS) {
    const t = career.bestTimes[ev];
    if (typeof t === 'number' && Number.isFinite(t) && t > 0 && t < 36000) {
      cleanBestTimes[ev] = Math.round(t * 1000) / 1000;
    }
  }

  const cleanByDiff: Partial<Record<'easy' | 'medium' | 'hard', EventId[]>> = {};
  for (const diff of ['easy', 'medium', 'hard'] as const) {
    const arr = career.completedByDifficulty?.[diff];
    if (Array.isArray(arr) && arr.length > 0) {
      cleanByDiff[diff] = Array.from(
        new Set(arr.filter((e): e is EventId => VALID_EVENTS.includes(e)))
      ).slice(0, 3);
    }
  }
  const cleanChamps = Array.from(new Set(career.championshipsWon ?? [])).slice(0, 3);

  return {
    uid,
    coins: Math.max(0, Math.min(10000000, Math.floor(career.coins))),
    ownedCars,
    wonEvents: Array.from(new Set(career.wonEvents)).slice(0, 3),
    unlockedEvents,
    completedEvents: Array.from(new Set(career.completedEvents)).slice(0, 3),
    bestTimes: cleanBestTimes,
    raceResults: career.raceResults.slice(-MAX_RACE_RESULTS),
    awardedRunIds: career.awardedRunIds.slice(-MAX_AWARDED_RUN_IDS),
    selectedEvent,
    selectedUpgrade: career.selectedUpgrade,
    unlockedUpgrades: Array.from(new Set(career.unlockedUpgrades)).slice(0, 2),
    firstRunCompleted: Boolean(career.firstRunCompleted),
    muted: Boolean(career.muted),
    effectsVolume: Math.max(0, Math.min(1, career.effectsVolume)),
    botDifficulty: career.botDifficulty,
    timeOfDay: career.timeOfDay,
    cameraMode: career.cameraMode,
    selectedColor: career.selectedColor,
    selectedCarModel: career.selectedCarModel,
    selectedGlbCar,
    completedByDifficulty: cleanByDiff,
    championshipsWon: cleanChamps,
    guestMigrated,
    createdAt: existingCreatedAt ?? serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export async function loadUserCloudCareer(uid: string): Promise<CloudCareerSnapshot> {
  const db = getFirebaseDb();
  if (!db) {
    return {
      career: createDefaultCareerState(),
      guestMigrated: false,
      createdAtValue: null,
      exists: false,
    };
  }
  const path = `users/${uid}/private/career`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'career'));
    if (!snap.exists()) {
      return {
        career: createDefaultCareerState(),
        guestMigrated: false,
        createdAtValue: null,
        exists: false,
      };
    }
    const raw = snap.data() as Record<string, unknown>;
    return {
      career: parseCareerFromFirestore(raw),
      guestMigrated: Boolean(raw.guestMigrated),
      createdAtValue: raw.createdAt ?? null,
      exists: true,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveUserCloudCareer(
  uid: string,
  career: CareerState,
  options: { guestMigrated: boolean; existingCreatedAt?: unknown }
): Promise<unknown> {
  const db = getFirebaseDb();
  if (!db) return null;
  const path = `users/${uid}/private/career`;
  const payload = serializeCareerForFirestore(
    career,
    uid,
    options.guestMigrated,
    options.existingCreatedAt
  );
  try {
    await setDoc(doc(db, 'users', uid, 'private', 'career'), payload);
    return payload.createdAt;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveUserPrivateProfile(user: {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}): Promise<void> {
  const db = getFirebaseDb();
  if (!db) return;
  const path = `users/${user.uid}/private/profile`;
  try {
    const ref = doc(db, 'users', user.uid, 'private', 'profile');
    const existingSnap = await getDoc(ref);
    const createdAt = existingSnap.exists()
      ? existingSnap.data()?.createdAt ?? serverTimestamp()
      : serverTimestamp();
    const displayName = (user.displayName ?? user.email?.split('@')[0] ?? 'Driver')
      .trim()
      .slice(0, 80) || 'Driver';
    await setDoc(ref, {
      uid: user.uid,
      displayName,
      ...(user.email ? { email: user.email.slice(0, 160) } : {}),
      ...(user.photoURL ? { photoUrl: user.photoURL.slice(0, 512) } : {}),
      createdAt,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
