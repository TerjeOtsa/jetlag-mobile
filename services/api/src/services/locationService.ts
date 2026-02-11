export type PingInput = {
  lat: number;
  lon: number;
  accuracy: number;
  timestamp: number;
};

export type PingThresholds = {
  rejectAccuracyMeters: number;
  flagSpeedKph: number;
  hardSpeedKph: number;
  jumpDistanceKm: number;
  jumpWindowMinutes: number;
};

export type PingEvaluation = {
  accepted: boolean;
  trustScore: number;
  flagged: boolean;
  reason?: string;
  speedKph?: number;
  distanceKm?: number;
};

export const DEFAULT_THRESHOLDS: PingThresholds = {
  rejectAccuracyMeters: 75,
  flagSpeedKph: 140,
  hardSpeedKph: 250,
  jumpDistanceKm: 8,
  jumpWindowMinutes: 5
};

const toRad = (value: number) => (value * Math.PI) / 180;

export const haversineKm = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.sin(dLon / 2) * Math.sin(dLon / 2) * Math.cos(lat1) * Math.cos(lat2);
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return R * c;
};

export const evaluatePing = (
  prev: PingInput | null,
  next: PingInput,
  thresholds: PingThresholds = DEFAULT_THRESHOLDS
): PingEvaluation => {
  let trustScore = 1;
  let flagged = false;
  let accepted = true;
  let reason: string | undefined;
  let speedKph: number | undefined;
  let distanceKm: number | undefined;

  if (next.accuracy > thresholds.rejectAccuracyMeters) {
    trustScore = Math.min(trustScore, 0.25);
    accepted = false;
    reason = "accuracy_too_low";
  } else if (next.accuracy > 40) {
    trustScore = Math.min(trustScore, 0.65);
  }

  if (prev) {
    const dtSeconds = (next.timestamp - prev.timestamp) / 1000;
    if (dtSeconds <= 0) {
      accepted = false;
      flagged = true;
      reason = reason ?? "non_monotonic_timestamp";
      trustScore = Math.min(trustScore, 0.1);
    } else {
      distanceKm = haversineKm(prev, next);
      speedKph = (distanceKm / dtSeconds) * 3600;
      const jumpWithinWindow =
        distanceKm >= thresholds.jumpDistanceKm &&
        dtSeconds <= thresholds.jumpWindowMinutes * 60;

      if (jumpWithinWindow) {
        flagged = true;
        reason = reason ?? "impossible_jump";
        trustScore = Math.min(trustScore, 0.2);
      }
      if (speedKph > thresholds.hardSpeedKph) {
        flagged = true;
        reason = reason ?? "speed_over_hard_limit";
        trustScore = Math.min(trustScore, 0.2);
      } else if (speedKph > thresholds.flagSpeedKph) {
        flagged = true;
        reason = reason ?? "speed_over_flag_limit";
        trustScore = Math.min(trustScore, 0.5);
      }
    }
  }

  trustScore = Math.max(0, Math.min(1, trustScore));
  return { accepted, trustScore, flagged, reason, speedKph, distanceKm };
};

export const getPairKey = (a: string, b: string) => (a < b ? `${a}:${b}` : `${b}:${a}`);
