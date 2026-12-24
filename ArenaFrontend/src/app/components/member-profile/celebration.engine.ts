import { Signal, signal, computed } from '@angular/core';

interface StreakMilestone { days: number; labelKey: string; icon: string; unlocked: boolean }
interface WorkoutMilestone { count: number; labelKey: string; icon: string; unlocked: boolean }
export interface AchievementUnlock { icon: string; isEmoji: boolean; labelKey: string; n: number }

export interface CelebrationEngineDeps {
  streakMilestones: Signal<StreakMilestone[]>;
  workoutMilestones: Signal<WorkoutMilestone[]>;
  currentStreak: Signal<number>;
}

/** Streak-welcome and achievement-unlock popups, pulled out of MemberProfile
 *  so that god-component stays focused on orchestration. Every member here
 *  was moved verbatim from member-profile.ts - same names, same bodies -
 *  only `this.<signal>` now resolves against the injected dependencies
 *  instead of the component. The component still owns the effect() that
 *  calls checkAndCelebrate() once per load, since that's tied to the page's
 *  own loading/section lifecycle rather than to the popups themselves. */
export class CelebrationEngine {
  private streakMilestones: Signal<StreakMilestone[]>;
  private workoutMilestones: Signal<WorkoutMilestone[]>;
  private currentStreak: Signal<number>;

  constructor(deps: CelebrationEngineDeps) {
    this.streakMilestones = deps.streakMilestones;
    this.workoutMilestones = deps.workoutMilestones;
    this.currentStreak = deps.currentStreak;
  }

  // ════════ Celebration modal (streak / achievement) ════════
  showCelebration = signal(false);
  confettiPieces = Array.from({ length: 32 }, (_, i) => ({
    left: (i * 7 + (i % 5) * 11) % 100,
    delay: (i % 8) * 0.13,
    duration: 2.3 + (i % 5) * 0.45,
    color: ['#C6EF2E', '#38BDF8', '#A78BFA', '#FB7185', '#FBBF24'][i % 5],
    size: 6 + (i % 4) * 3,
    round: i % 3 === 0,
  }));

  closeCelebration(): void { this.showCelebration.set(false); }

  /** Confetti only for celebratory tiers (3+ day streak), so a 0/1-day
   *  "welcome back" stays calm and the milestones feel earned. */
  celebrationConfetti = computed(() => this.currentStreak() >= 3);

  /** Pop the streak-tier welcome modal once per browser session. */
  private maybeShowWelcome(): void {
    let seen = false;
    try { seen = sessionStorage.getItem('arena_dash_welcome') === '1'; } catch { seen = false; }
    if (seen) return;
    try { sessionStorage.setItem('arena_dash_welcome', '1'); } catch { /* ignore */ }
    setTimeout(() => this.showCelebration.set(true), 600);
  }

  // ════════ Achievement unlocked modal ════════
  // Fires once when a member NEWLY earns a streak/workout milestone. The set of
  // already-earned milestones is persisted; on first ever run we seed it
  // silently so we only celebrate genuinely new unlocks going forward.
  private readonly achievedKey = 'arena_achieved_milestones';
  achievementUnlock = signal<AchievementUnlock | null>(null);
  closeAchievement(): void { this.achievementUnlock.set(null); }

  /** Every currently-unlocked milestone, ordered least → most significant. */
  private allUnlockedAchievements(): { key: string; icon: string; isEmoji: boolean; labelKey: string; n: number }[] {
    const out: { key: string; icon: string; isEmoji: boolean; labelKey: string; n: number }[] = [];
    for (const m of this.streakMilestones()) {
      if (m.unlocked) out.push({ key: `streak-${m.days}`, icon: m.icon, isEmoji: false, labelKey: m.labelKey, n: m.days });
    }
    for (const m of this.workoutMilestones()) {
      if (m.unlocked) out.push({ key: `workout-${m.count}`, icon: m.icon, isEmoji: true, labelKey: m.labelKey, n: m.count });
    }
    return out;
  }

  /** Returns true when a newly-earned milestone was found (and queued to celebrate). */
  private checkNewAchievements(): boolean {
    const unlocked = this.allUnlockedAchievements();
    let seen: string[] | null = null;
    try {
      const raw = localStorage.getItem(this.achievedKey);
      seen = raw === null ? null : (JSON.parse(raw) ?? []);
    } catch { seen = []; }

    // First ever run — seed silently, celebrate only future unlocks.
    if (seen === null) {
      try { localStorage.setItem(this.achievedKey, JSON.stringify(unlocked.map(u => u.key))); } catch { /* ignore */ }
      return false;
    }

    const seenSet = new Set(seen);
    const newly = unlocked.filter(u => !seenSet.has(u.key));
    if (!newly.length) return false;

    try { localStorage.setItem(this.achievedKey, JSON.stringify(unlocked.map(u => u.key))); } catch { /* ignore */ }
    // Celebrate the most significant newly-earned milestone.
    const best = newly[newly.length - 1];
    setTimeout(() => this.achievementUnlock.set({ icon: best.icon, isEmoji: best.isEmoji, labelKey: best.labelKey, n: best.n }), 700);
    return true;
  }

  /** Run once per page load: a newly-earned achievement takes priority over
   *  the generic welcome, so the member never sees two overlays stacked. */
  checkAndCelebrate(): void {
    if (this.checkNewAchievements()) return;
    this.maybeShowWelcome();
  }
}
