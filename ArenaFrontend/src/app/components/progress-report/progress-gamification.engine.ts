import { computed } from '@angular/core';
import type { ProgressLogDto, ProgressSummaryDto } from '../../core/services/progress-report.service';
import type { TrendDir, TrendResult } from './progress-report-trend.util';

export interface GoalConfig {
  targetWeight: number;
  startWeight: number;
}

interface AchievementCheck {
  id: string; icon: string; label: string;
  /** For count-based achievements: the goal value, plus the current value getter (drives challenge progress bars). */
  target?: number;
  value?: (logs: number, streak: number | null, summary: ProgressSummaryDto | null) => number;
  check: (logs: number, streak: number | null, summary: ProgressSummaryDto | null) => boolean;
}

const ACHIEVEMENT_DEFS: AchievementCheck[] = [
  { id: 'first_log', icon: 'fa-solid fa-bullseye', label: 'progressReport.achFirstLog', target: 1, value: (l) => l, check: (l) => l >= 1 },
  { id: 'streak_3', icon: 'fa-solid fa-fire', label: 'progressReport.achStreak3', target: 3, value: (_, s) => s ?? 0, check: (_, s) => s != null && s >= 3 },
  { id: 'streak_7', icon: 'fa-solid fa-star', label: 'progressReport.achStreak7', target: 7, value: (_, s) => s ?? 0, check: (_, s) => s != null && s >= 7 },
  { id: 'logs_5', icon: 'fa-solid fa-chart-column', label: 'progressReport.achLogs5', target: 5, value: (l) => l, check: (l) => l >= 5 },
  { id: 'logs_10', icon: 'fa-solid fa-medal', label: 'progressReport.achLogs10', target: 10, value: (l) => l, check: (l) => l >= 10 },
  { id: 'fat_loss', icon: 'fa-solid fa-droplet', label: 'progressReport.achFatLoss', check: (l, _, s) => l >= 2 && s != null && (s.bodyFatChange ?? 0) < 0 },
  { id: 'muscle_gain', icon: 'fa-solid fa-dumbbell', label: 'progressReport.achMuscleGain', check: (l, _, s) => l >= 2 && s != null && (s.muscleMassChange ?? 0) > 0 },
  { id: 'weight_down', icon: 'fa-solid fa-arrow-trend-down', label: 'progressReport.achWeightDown', check: (l, _, s) => l >= 2 && s != null && (s.weightChange ?? 0) < 0 },
];

export interface GamificationDeps {
  logs: () => ProgressLogDto[];
  summary: () => ProgressSummaryDto | null;
  trend: () => TrendResult | null;
  goalConfig: () => GoalConfig | null;
  daysSinceFirstLog: () => number | null;
  isImproving: (current: ProgressLogDto, previous: ProgressLogDto) => boolean;
}

/**
 * Arena Momentum: achievements, the synthesized momentum score, level/XP and
 * live challenges - all derived from the member's log history. Pulled out of
 * ProgressReportComponent (verbatim logic, same computed()s) purely for file
 * size; it still reads the component's own signals via the accessor
 * functions in `deps`, so behavior is unchanged.
 */
export class ProgressGamificationEngine {
  constructor(private readonly deps: GamificationDeps) {}

  /** Achievement badges computed from log data */
  achievements = computed(() => {
    const logs = this.deps.logs();
    const streak = this.deps.daysSinceFirstLog();
    return ACHIEVEMENT_DEFS.map(def => ({
      ...def,
      unlocked: def.check(logs.length, streak, this.deps.summary()),
    }));
  });

  unlockedAchievements = computed(() => this.achievements().filter(a => a.unlocked));

  // ── Arena Momentum: synthesized score, level/XP, and live challenges ──

  /** 0–100 momentum score from recent trajectory, streak and consistency. */
  momentumScore = computed<number | null>(() => {
    const s = this.deps.summary();
    if (!s || this.deps.logs().length === 0) return null;
    let score = 50;
    const t = this.deps.trend();
    const goal = this.deps.goalConfig();
    const wantLighter = goal ? goal.startWeight > goal.targetWeight : true;
    if (t) {
      if (t.weight === (wantLighter ? 'down' : 'up')) score += 12;
      else if (t.weight === (wantLighter ? 'up' : 'down')) score -= 8;
      if (t.bodyFat === 'down') score += 10; else if (t.bodyFat === 'up') score -= 6;
      if (t.muscleMass === 'up') score += 10; else if (t.muscleMass === 'down') score -= 6;
    }
    score += Math.min(15, this.deps.daysSinceFirstLog() ?? 0);
    score += Math.min(13, this.deps.logs().length * 2);
    return Math.max(5, Math.min(100, Math.round(score)));
  });

  momentumTier = computed(() => {
    const sc = this.momentumScore();
    if (sc == null) return null;
    if (sc >= 80) return { key: 'progressReport.tierUnstoppable', cls: 'tier-unstoppable' };
    if (sc >= 60) return { key: 'progressReport.tierOnFire', cls: 'tier-onfire' };
    if (sc >= 40) return { key: 'progressReport.tierBuilding', cls: 'tier-building' };
    return { key: 'progressReport.tierIgniting', cls: 'tier-igniting' };
  });

  momentumTrend = computed<TrendDir>(() => {
    const l = this.deps.logs();
    if (l.length < 2) return 'stable';
    return this.deps.isImproving(l[0], l[1]) ? 'up' : 'down';
  });

  readonly momentumCirc = 2 * Math.PI * 80;
  momentumOffset = computed(() => this.momentumCirc * (1 - (this.momentumScore() ?? 0) / 100));

  /** Tap-to-reveal breakdown of how the momentum score is composed. */
  momentumBreakdown = computed<{ key: string; points: number; params?: Record<string, unknown> }[]>(() => {
    const s = this.deps.summary();
    const logs = this.deps.logs();
    if (!s || logs.length === 0) return [];
    const t = this.deps.trend();
    const goal = this.deps.goalConfig();
    const wantLighter = goal ? goal.startWeight > goal.targetWeight : true;
    const rows: { key: string; points: number; params?: Record<string, unknown> }[] = [
      { key: 'progressReport.bdBase', points: 50 },
    ];
    if (t) {
      rows.push({ key: 'progressReport.bdWeight', points: t.weight === (wantLighter ? 'down' : 'up') ? 12 : t.weight === (wantLighter ? 'up' : 'down') ? -8 : 0 });
      rows.push({ key: 'progressReport.bdBodyFat', points: t.bodyFat === 'down' ? 10 : t.bodyFat === 'up' ? -6 : 0 });
      rows.push({ key: 'progressReport.bdMuscle', points: t.muscleMass === 'up' ? 10 : t.muscleMass === 'down' ? -6 : 0 });
    }
    const days = this.deps.daysSinceFirstLog() ?? 0;
    rows.push({ key: 'progressReport.bdStreak', points: Math.min(15, days), params: { n: days } });
    rows.push({ key: 'progressReport.bdConsistency', points: Math.min(13, logs.length * 2), params: { n: logs.length } });
    return rows;
  });

  /** XP from logs, streak days and unlocked badges → drives the level. */
  xp = computed(() =>
    this.deps.logs().length * 100 + (this.deps.daysSinceFirstLog() ?? 0) * 20 + this.unlockedAchievements().length * 50
  );
  private readonly XP_PER_LEVEL = 400;
  level = computed(() => Math.floor(this.xp() / this.XP_PER_LEVEL) + 1);
  xpIntoLevel = computed(() => this.xp() % this.XP_PER_LEVEL);
  xpForLevel = computed(() => this.XP_PER_LEVEL);
  xpPct = computed(() => Math.round((this.xpIntoLevel() / this.XP_PER_LEVEL) * 100));
  levelTitle = computed(() => {
    const lv = this.level();
    if (lv >= 11) return 'progressReport.levelLegend';
    if (lv >= 9) return 'progressReport.levelChampion';
    if (lv >= 7) return 'progressReport.levelWarrior';
    if (lv >= 5) return 'progressReport.levelContender';
    if (lv >= 3) return 'progressReport.levelChallenger';
    return 'progressReport.levelRookie';
  });

  /** Locked count-based achievements, surfaced as live challenges with progress. */
  activeChallenges = computed(() => {
    const logsN = this.deps.logs().length;
    const streak = this.deps.daysSinceFirstLog();
    const summary = this.deps.summary();
    return ACHIEVEMENT_DEFS
      .filter(d => d.target != null && d.value && !d.check(logsN, streak, summary))
      .map(d => {
        const cur = Math.min(d.value!(logsN, streak, summary), d.target!);
        return {
          id: d.id,
          icon: d.icon,
          label: d.label,
          current: cur,
          target: d.target!,
          pct: Math.round((cur / d.target!) * 100),
          remaining: Math.max(0, d.target! - cur),
        };
      })
      .sort((a, b) => b.pct - a.pct)
      .slice(0, 3);
  });
}
