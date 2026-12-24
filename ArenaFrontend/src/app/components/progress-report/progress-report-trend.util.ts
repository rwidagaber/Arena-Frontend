import type { ProgressLogDto } from '../../core/services/progress-report.service';

export type TrendDir = 'up' | 'down' | 'stable';

export interface TrendResult {
  weight: TrendDir;
  bodyFat: TrendDir;
  muscleMass: TrendDir;
}

function direction(diff: number): TrendDir {
  if (diff > 0.5) return 'up';
  if (diff < -0.5) return 'down';
  return 'stable';
}

/** Oldest vs. newest entry in a (newest-first) list, per metric. */
export function calcTrend(entries: ProgressLogDto[]): TrendResult {
  const first = entries[entries.length - 1];
  const last = entries[0];
  return {
    weight: direction(last.weight - first.weight),
    bodyFat: last.bodyFat != null && first.bodyFat != null ? direction(last.bodyFat - first.bodyFat) : 'stable',
    muscleMass: last.muscleMass != null && first.muscleMass != null ? direction(last.muscleMass - first.muscleMass) : 'stable',
  };
}

export function trendIcon(dir: TrendDir): string {
  if (dir === 'up') return '↑';
  if (dir === 'down') return '↓';
  return '→';
}

export function formatTrendDiff(val: number): string {
  const prefix = val > 0 ? '+' : '';
  return `${prefix}${val.toFixed(1)}`;
}

export function isImprovingEntry(current: ProgressLogDto, previous: ProgressLogDto): boolean {
  if (!previous) return true;
  const weightDown = current.weight <= previous.weight;
  const fatDown = current.bodyFat != null && previous.bodyFat != null && current.bodyFat <= previous.bodyFat;
  const muscleUp = current.muscleMass != null && previous.muscleMass != null && current.muscleMass >= previous.muscleMass;
  const checks = [weightDown];
  if (current.bodyFat != null && previous.bodyFat != null) checks.push(fatDown);
  if (current.muscleMass != null && previous.muscleMass != null) checks.push(muscleUp);
  return checks.filter(Boolean).length >= Math.ceil(checks.length / 2);
}
