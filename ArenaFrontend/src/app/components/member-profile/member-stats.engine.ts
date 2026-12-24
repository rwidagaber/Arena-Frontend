import { Signal, computed } from '@angular/core';
import type { AttendanceRecord, ProgressSummaryDto } from '../../core/services/progress-report.service';
import type { MemberProfile as MemberProfileModel } from '../../core/models/member';
import type { WorkoutPlanDto } from '../../core/models/workout';
import type { BookingDto } from '../../core/models/booking';
import type { StreakFreezeStatus } from '../../core/services/streak-freeze.service';
import type { TranslationService } from '../../core/services/translation.service';

export interface MemberStatsEngineDeps {
  profile: Signal<MemberProfileModel | null>;
  attendances: Signal<AttendanceRecord[]>;
  progressSummary: Signal<ProgressSummaryDto | null>;
  workoutPlan: Signal<WorkoutPlanDto | null>;
  bookings: Signal<BookingDto[]>;
  streakFreezeStatus: Signal<StreakFreezeStatus | null>;
  weeklyTarget: Signal<number>;
  i18n: TranslationService;
}

/** All client-derived dashboard stats (streaks, insights, booking/freeze math,
 *  achievements) pulled out of MemberProfile so that god-component stays
 *  focused on orchestration. Every member here was moved verbatim from
 *  member-profile.ts - same names, same bodies - only `this.<signal>` now
 *  resolves against the injected dependencies instead of the component. */
export class MemberStatsEngine {
  private profile: Signal<MemberProfileModel | null>;
  private attendances: Signal<AttendanceRecord[]>;
  private progressSummary: Signal<ProgressSummaryDto | null>;
  private workoutPlan: Signal<WorkoutPlanDto | null>;
  private bookings: Signal<BookingDto[]>;
  private streakFreezeStatus: Signal<StreakFreezeStatus | null>;
  private weeklyTarget: Signal<number>;
  private i18n: TranslationService;

  constructor(deps: MemberStatsEngineDeps) {
    this.profile = deps.profile;
    this.attendances = deps.attendances;
    this.progressSummary = deps.progressSummary;
    this.workoutPlan = deps.workoutPlan;
    this.bookings = deps.bookings;
    this.streakFreezeStatus = deps.streakFreezeStatus;
    this.weeklyTarget = deps.weeklyTarget;
    this.i18n = deps.i18n;
  }

  private currentLang = computed(() => this.i18n.currentLang());

  timeOfDay = computed(() => {
    const h = new Date().getHours();
    if (h < 12) return 'morning';
    if (h < 17) return 'afternoon';
    return 'evening';
  });

  /** Today's suggested session from the active plan. The plan's days aren't
      bound to calendar weekdays, so we rotate through them by day-of-week to
      give a stable "today" suggestion. Returns null when there's no plan. */
  todaysWorkout = computed(() => {
    const plan = this.workoutPlan();
    if (!plan?.days?.length) return null;
    const day = plan.days[new Date().getDay() % plan.days.length];
    const exercises = day.exercises ?? [];
    const muscles = [...new Set(
      exercises.map(e => (e.muscleGroup ?? e.exercise?.muscleGroup ?? '').trim()).filter(Boolean)
    )].slice(0, 3);
    const preview = exercises
      .map(e => (e.exercise?.name ?? e.name ?? '').trim())
      .filter(Boolean)
      .slice(0, 3);
    return { dayName: day.dayName, count: exercises.length, muscles, preview };
  });

  private readonly quoteCount = 18;

  /** Translation key for today's rotating motivational quote (memberProfile.quotes.q0..q17). */
  dailyQuoteKey = computed(() => {
    const n = new Date();
    const diff = n.getTime() - new Date(n.getFullYear(), 0, 0).getTime();
    const dayOfYear = Math.floor(diff / 86400000);
    return `memberProfile.quotes.q${dayOfYear % this.quoteCount}`;
  });

  planLevel = computed(() => {
    const sub = this.profile()?.activeSubscription;
    if (!sub) return '';
    return sub.planNameEn || '';
  });

  planMonthlyCap = computed(() => {
    const level = this.planLevel();
    if (level.toLowerCase().includes('platinum')) return 30;
    if (level.toLowerCase().includes('gold')) return 20;
    if (level.toLowerCase().includes('silver')) return 15;
    if (level.toLowerCase().includes('bronze')) return 10;
    return 20;
  });

  monthlyProgressPercent = computed(() => {
    const s = this.sessionsThisMonth();
    const t = this.monthlyTarget();
    return t > 0 ? Math.min(Math.round((s / t) * 100), 100) : 0;
  });

  streakMilestones = computed(() => [
    { days: 3, labelKey: 'memberProfile.dash.ms3Days', icon: 'calendar-check', unlocked: this.currentStreak() >= 3 },
    { days: 7, labelKey: 'memberProfile.dash.ms7Days', icon: 'star', unlocked: this.currentStreak() >= 7 },
    { days: 14, labelKey: 'memberProfile.dash.ms2Weeks', icon: 'shield', unlocked: this.currentStreak() >= 14 },
    { days: 21, labelKey: 'memberProfile.dash.ms3Weeks', icon: 'trophy', unlocked: this.currentStreak() >= 21 },
    { days: 30, labelKey: 'memberProfile.dash.ms30Days', icon: 'crown', unlocked: this.currentStreak() >= 30 },
  ]);

  nextStreakMilestone = computed(() => {
    const s = this.currentStreak();
    const milestones = [3, 7, 14, 21, 30];
    for (const m of milestones) {
      if (s < m) return { target: m, remaining: m - s };
    }
    return null;
  });

  workoutMilestones = computed(() => [
    { count: 10, labelKey: 'memberProfile.dash.wmWorkouts', icon: '🎯', unlocked: this.totalWorkouts() >= 10 },
    { count: 25, labelKey: 'memberProfile.dash.wmWorkouts', icon: '⚡', unlocked: this.totalWorkouts() >= 25 },
    { count: 50, labelKey: 'memberProfile.dash.wmWorkouts', icon: '💎', unlocked: this.totalWorkouts() >= 50 },
    { count: 100, labelKey: 'memberProfile.dash.wmWorkouts', icon: '👑', unlocked: this.totalWorkouts() >= 100 },
  ]);

  /** Live tally of unlocked milestones for the Achievements header. */
  achievementsUnlocked = computed(() =>
    this.streakMilestones().filter(m => m.unlocked).length
    + this.workoutMilestones().filter(m => m.unlocked).length);
  achievementsTotal = computed(() => this.streakMilestones().length + this.workoutMilestones().length);

  /* ════════════════════════════════════════════════════════════════
     ANALYTICS — all derived client-side from data already loaded.
     ════════════════════════════════════════════════════════════════ */

  /** Days since the most recent progress (weight) log; null if none yet. */
  daysSinceWeightLog = computed<number | null>(() => {
    const data = this.weightLogData();
    if (!data.length) return null;
    const last = data[data.length - 1].date;
    return Math.floor((this.startOfDay(new Date()) - this.startOfDay(last)) / 86400000);
  });

  /** Sessions logged in the previous calendar month. */
  lastMonthSessions = computed(() => {
    const now = new Date();
    const lm = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return this.attendanceDays().filter(d => d.getFullYear() === lm.getFullYear() && d.getMonth() === lm.getMonth()).length;
  });
  /** This month's sessions minus last month's (signed). */
  monthOverMonth = computed(() => this.sessionsThisMonth() - this.lastMonthSessions());
  /** Month completion vs the plan's monthly target (0–100). */
  consistencyPct = computed(() => {
    const t = this.monthlyTarget();
    return t > 0 ? Math.min(100, Math.round((this.sessionsThisMonth() / t) * 100)) : 0;
  });

  /** Rule-based coaching insights, highest-priority first (top 3 shown). */
  smartInsights = computed<{ icon: string; key: string; params?: Record<string, unknown> }[]>(() => {
    const out: { icon: string; key: string; params?: Record<string, unknown> }[] = [];
    const since = this.daysSinceLastWorkout();
    // Only nudge "come back" when there's no freeze-protected streak covering the gap —
    // otherwise this contradicts the streak insight below (a rest-day-pass keeps the
    // streak alive while daysSinceLastWorkout, which only counts real attendance, grows).
    if (since != null && since >= 3 && this.currentStreak() === 0) out.push({ icon: 'bolt', key: 'memberProfile.dash.insightComeback', params: { n: since } });

    const remain = Math.max(0, this.monthlyTarget() - this.sessionsThisMonth());
    if (this.monthlyTarget() > 0) {
      if (remain === 0) out.push({ icon: 'trophy', key: 'memberProfile.dash.insightMonthMet' });
      else if (remain <= 3) out.push({ icon: 'trophy', key: 'memberProfile.dash.insightMonthGap', params: { n: remain } });
    }
    if (this.currentStreak() >= 3) out.push({ icon: 'fire', key: 'memberProfile.dash.insightStreak', params: { n: this.currentStreak() } });

    const eta = this.goalEta();
    const target = this.profile()?.targetWeight;
    if (eta.date && target != null) {
      const days = Math.max(1, Math.round((eta.date.getTime() - this.startOfDay(new Date())) / 86400000));
      out.push({ icon: 'bolt', key: 'memberProfile.dash.insightGoalEta', params: { target, n: days } });
    }
    const wc = this.weekComparison().change;
    if (wc > 0) out.push({ icon: 'star', key: 'memberProfile.dash.insightWeekUp', params: { n: wc } });

    const dsl = this.daysSinceWeightLog();
    if (dsl == null) out.push({ icon: 'calendar-check', key: 'memberProfile.dash.insightLogFirst' });
    else if (dsl >= 10) out.push({ icon: 'calendar-check', key: 'memberProfile.dash.insightLogStale', params: { n: dsl } });

    if (out.length === 0) out.push({ icon: 'bolt', key: 'memberProfile.dash.insightStart' });
    return out.slice(0, 3);
  });

  /** Last 5 weeks (Mon-aligned) of check-in cells for the calendar. Each trained
   *  day is labelled with the weekday it fell on (e.g. "Mon"), localized to the
   *  active language. */
  checkinCalendar = computed<{ dayNum: number; active: boolean; isToday: boolean; future: boolean; missed: boolean; firstOfMonth: boolean; label: string }[]>(() => {
    const active = new Set(this.attendanceDays().map(d => d.getTime()));
    const frozen = new Set(this.allFrozenDates());
    const locale = this.currentLang() === 'ar' ? 'ar' : 'en';
    const today = new Date(this.startOfDay(new Date()));
    const dow = today.getDay();
    const monThisWeek = new Date(today);
    monThisWeek.setDate(today.getDate() - (dow === 0 ? 6 : dow - 1));
    const start = new Date(monThisWeek);
    start.setDate(monThisWeek.getDate() - 7 * 4);
    const cells = [];
    for (let i = 0; i < 35; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const t = d.getTime();
      const isActive = active.has(t);
      let label = '';
      if (isActive) {
        label = d.toLocaleDateString(locale, { weekday: 'short' });
      }
      cells.push({
        dayNum: d.getDate(),
        active: isActive,
        isToday: t === today.getTime(),
        future: t > today.getTime(),
        // Skipped: a past day with no check-in that wasn't covered by a rest-day pass.
        missed: !isActive && t < today.getTime() && !frozen.has(t),
        firstOfMonth: d.getDate() === 1,
        label,
      });
    }
    return cells;
  });

  /** Number of days trained within the 5-week calendar window. */
  heatmapActiveCount = computed(() => this.checkinCalendar().filter(c => c.active).length);

  /** Muscle-group distribution across the active plan (top 5, with %). */
  muscleGroupFocus = computed(() => {
    const plan = this.workoutPlan();
    if (!plan?.days?.length) return [] as { name: string; n: number; pct: number }[];
    const counts = new Map<string, number>();
    for (const day of plan.days) {
      for (const ex of day.exercises ?? []) {
        const mg = (ex.muscleGroup ?? ex.exercise?.muscleGroup ?? '').trim();
        if (!mg) continue;
        counts.set(mg, (counts.get(mg) ?? 0) + 1);
      }
    }
    const total = [...counts.values()].reduce((a, b) => a + b, 0) || 1;
    return [...counts.entries()]
      .map(([name, n]) => ({ name, n, pct: Math.round((n / total) * 100) }))
      .sort((a, b) => b.n - a.n)
      .slice(0, 5);
  });

  streakMessage = computed(() => {
    const s = this.currentStreak();
    if (s === 0) return { icon: 'bolt', titleKey: 'memberProfile.dash.streakReadyTitle', subKey: 'memberProfile.dash.streakReadySub', n: s };
    if (s === 1) return { icon: 'fire', titleKey: 'memberProfile.dash.streakDay1Title', subKey: 'memberProfile.dash.streakDay1Sub', n: s };
    if (s === 2) return { icon: 'fire', titleKey: 'memberProfile.dash.streakTitle', subKey: 'memberProfile.dash.streak2Sub', n: s };
    if (s >= 3 && s < 7) return { icon: 'fire', titleKey: 'memberProfile.dash.streakTitle', subKey: 'memberProfile.dash.streakFireSub', n: s };
    if (s >= 7 && s < 14) return { icon: 'star', titleKey: 'memberProfile.dash.streakTitle', subKey: 'memberProfile.dash.streakWeekSub', n: s };
    if (s >= 14 && s < 21) return { icon: 'shield', titleKey: 'memberProfile.dash.streakTitle', subKey: 'memberProfile.dash.streak2WeekSub', n: s };
    if (s >= 21 && s < 30) return { icon: 'trophy', titleKey: 'memberProfile.dash.streakTitle', subKey: 'memberProfile.dash.streak3WeekSub', n: s };
    if (s >= 30) return { icon: 'crown', titleKey: 'memberProfile.dash.streakTitle', subKey: 'memberProfile.dash.streak30Sub', n: s };
    return { icon: 'fire', titleKey: 'memberProfile.dash.streakTitle', subKey: 'memberProfile.dash.streakKeepSub', n: s };
  });

  subscriptionExpired = computed(() => {
    const sub = this.profile()?.activeSubscription;
    if (!sub) return true;
    if (this.profile()?.isActive === false) return true;
    if ((sub.status || '').toLowerCase().includes('expired')) return true;
    const days = this.subscriptionDaysRemaining();
    return days != null && days <= 0;
  });
  hasAiAccess = computed(() => {
    const sub = this.profile()?.activeSubscription;
    return !!sub && sub.hasAI === true && !this.subscriptionExpired();
  });
  /** Card is locked (blurred behind an unlock CTA) when AI access is missing. */
  aiCardLocked = computed(() => !this.hasAiAccess());

  sessionsRemaining = computed(() => {
    const sub = this.profile()?.activeSubscription;
    if (!sub || sub.remainingSessions == null) return null;
    return sub.remainingSessions;
  });

  private isConfirmed(b: BookingDto): boolean {
    return b.status === 1 || b.status === '1' || b.status === 'Confirmed';
  }

  /** Soonest upcoming confirmed booking, with a friendly day-kind for labelling. */
  nextSession = computed(() => {
    const now = Date.now();
    const upcoming = this.bookings()
      .filter(b => this.isConfirmed(b))
      .map(b => {
        let when = NaN;
        try { when = new Date(`${b.bookingDate.split('T')[0]}T${b.startTime}`).getTime(); } catch { /* skip unparseable */ }
        return { when };
      })
      .filter(x => !Number.isNaN(x.when) && x.when > now)
      .sort((a, b) => a.when - b.when);
    const first = upcoming[0];
    if (!first) return null;
    const date = new Date(first.when);
    const diffDays = Math.round((this.startOfDay(date) - this.startOfDay(new Date())) / 86400000);
    const dayKind: 'today' | 'tomorrow' | 'other' = diffDays === 0 ? 'today' : diffDays === 1 ? 'tomorrow' : 'other';
    return { date, dayKind };
  });

  /** One weekly pass per 3 sessions attended this month (12/month → 4/week), clamped 1–7. */
  restPassAllowance = computed(() => this.streakFreezeStatus()?.weeklyAllowance ?? 1);
  frozenDates = computed(() =>
    (this.streakFreezeStatus()?.frozenDates ?? []).map(d => this.startOfDay(new Date(d))));
  /** Frozen dates across the lookback window — the check-in calendar looks back 5 weeks. */
  allFrozenDates = computed(() =>
    (this.streakFreezeStatus()?.allFrozenDates ?? []).map(d => this.startOfDay(new Date(d))));
  /** Passes left this week out of the volume-based weekly allowance. */
  freezesLeft = computed(() => this.streakFreezeStatus()?.freezesLeft ?? 0);
  freezeAvailable = computed(() => this.streakFreezeStatus()?.freezeAvailable ?? false);
  frozenToday = computed(() => this.streakFreezeStatus()?.frozenToday ?? false);

  /** Check-in days plus any frozen (rest-day-pass) days — used for streak math only. */
  private streakDays = computed<Date[]>(() => {
    const set = new Set(this.attendanceDays().map(d => d.getTime()));
    for (const t of this.frozenDates()) set.add(t);
    return [...set].map(t => new Date(t));
  });

  // ── #1 Streak at risk: have a live streak but haven't shown up today ──
  streakAtRisk = computed(() => {
    const s = this.currentStreak();
    const d = this.daysSinceLastWorkout();
    return s > 0 && !this.frozenToday() && d != null && d >= 1;
  });

  weeklyGoalPercent = computed(() => {
    const t = this.weeklyTarget();
    return t > 0 ? Math.min(100, Math.round((this.weeklySessionCount() / t) * 100)) : 0;
  });
  weeklyGoalMet = computed(() => this.weeklySessionCount() >= this.weeklyTarget());

  // ── #6 Goal ETA: project when target weight is reached at current pace ──
  goalEta = computed<{ reached: boolean; date: Date | null }>(() => {
    const data = this.weightLogData(); // ascending by date
    const target = this.profile()?.targetWeight;
    if (target == null || data.length < 2) return { reached: false, date: null };
    const first = data[0];
    const last = data[data.length - 1];
    const spanDays = (last.date.getTime() - first.date.getTime()) / 86400000;
    // Need at least a week of history — a couple of same-day logs would
    // extrapolate wild rates (e.g. "10 kg in 8 days").
    if (spanDays < 7) return { reached: false, date: null };
    const remaining = target - last.weight;
    if (Math.abs(remaining) < 0.1) return { reached: true, date: null };
    let ratePerDay = (last.weight - first.weight) / spanDays;
    // Only project if the trend is actually moving toward the target
    if (ratePerDay === 0 || Math.sign(ratePerDay) !== Math.sign(remaining)) return { reached: false, date: null };
    // Cap the projected pace at ~1.5 kg/week so noisy logs can't promise
    // physiologically impossible timelines.
    const maxRatePerDay = 1.5 / 7;
    if (Math.abs(ratePerDay) > maxRatePerDay) ratePerDay = Math.sign(ratePerDay) * maxRatePerDay;
    const daysToGo = remaining / ratePerDay;
    if (daysToGo <= 0 || daysToGo > 3650) return { reached: false, date: null };
    return { reached: false, date: new Date(last.date.getTime() + daysToGo * 86400000) };
  });

  /** Personalized one-line nudge shown above the daily quote. */
  motivationNudge = computed<{ key: string; params?: Record<string, unknown> }>(() => {
    if (this.streakAtRisk()) return { key: 'memberProfile.dash.nudgeRisk' };
    if (this.weeklyGoalMet()) return { key: 'memberProfile.dash.nudgeWeeklyMet' };
    if (this.currentStreak() > 0) return { key: 'memberProfile.dash.nudgeStreak', params: { n: this.currentStreak() } };
    const toGo = Math.max(0, this.weeklyTarget() - this.weeklySessionCount());
    if (this.weeklySessionCount() > 0 && toGo > 0) return { key: 'memberProfile.dash.nudgeWeekly', params: { n: toGo } };
    return { key: 'memberProfile.dash.nudgeStart' };
  });

  sessionsThisMonth = computed(() => {
    // Real check-ins logged this calendar month — the true "sessions this month".
    const dates = this.getDatesFromAttendance(this.attendances());
    const now = new Date();
    const logged = dates.filter(d => d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()).length;
    if (logged > 0) return logged;
    // Fallback only when no attendance is available: derive from the subscription's
    // remaining sessions. (remainingSessions is a plan total, not per-month, and a
    // check-in doesn't decrement it, so it can't be the primary source.)
    const rem = this.sessionsRemaining();
    if (rem != null) return Math.max(0, this.planMonthlyCap() - rem);
    return 0;
  });

  monthlyTarget = computed(() => this.planMonthlyCap());

  totalWorkouts = computed(() => {
    return this.getDatesFromAttendance(this.attendances()).length;
  });

  currentStreak = computed(() => {
    const dates = this.streakDays().sort((a, b) => b.getTime() - a.getTime());
    if (!dates.length) return 0;
    const today = new Date(this.startOfDay(new Date()));
    let checkDate = new Date(today);
    if (dates[0].getTime() < today.getTime()) checkDate.setDate(checkDate.getDate() - 1);
    let streak = 0;
    while (dates.some(d => d.getTime() === checkDate.getTime())) {
      streak++;
      checkDate.setDate(checkDate.getDate() - 1);
    }
    return streak;
  });

  weeklyActivity = computed(() => {
    const dates = this.getDatesFromAttendance(this.attendances());
    const today = new Date(this.startOfDay(new Date()));
    const dayOfWeek = today.getDay();
    const monday = new Date(today);
    monday.setDate(today.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1));
    monday.setHours(0, 0, 0, 0);

    const labels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    const days: { label: string; active: boolean; isToday: boolean }[] = [];
    for (let i = 0; i < 7; i++) {
      const date = new Date(monday);
      date.setDate(monday.getDate() + i);
      days.push({
        label: labels[i],
        active: dates.some(d => d.getTime() === date.getTime()),
        isToday: date.getTime() === today.getTime(),
      });
    }
    return days;
  });

  weeklySessionCount = computed(() => {
    return this.weeklyActivity().filter(d => d.active).length;
  });

  weekComparison = computed(() => {
    const dates = this.getDatesFromAttendance(this.attendances());
    const today = new Date(this.startOfDay(new Date()));
    const dayOfWeek = today.getDay();
    const monday = new Date(today);
    monday.setDate(today.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1));
    monday.setHours(0, 0, 0, 0);

    const lastMonday = new Date(monday);
    lastMonday.setDate(monday.getDate() - 7);

    let thisWeek = 0;
    let lastWeek = 0;
    for (let i = 0; i < 7; i++) {
      const d1 = new Date(monday);
      d1.setDate(monday.getDate() + i);
      const d2 = new Date(lastMonday);
      d2.setDate(lastMonday.getDate() + i);
      if (dates.some(d => d.getTime() === d1.getTime())) thisWeek++;
      if (dates.some(d => d.getTime() === d2.getTime())) lastWeek++;
    }
    return { thisWeek, lastWeek, change: thisWeek - lastWeek };
  });

  sessionsCompleted = computed(() => {
    const s = this.sessionsThisMonth();
    if (s === 0) return { key: 'memberProfile.dash.sessionsNone', n: s };
    if (s <= 3) return { key: 'memberProfile.dash.sessionsFew', n: s };
    if (s <= 10) return { key: 'memberProfile.dash.sessionsMid', n: s };
    return { key: 'memberProfile.dash.sessionsElite', n: s };
  });

  /* ── Progress Summary derived ── */
  currentBodyFat = computed(() => this.progressSummary()?.currentBodyFat ?? null);
  bodyFatChange = computed(() => this.progressSummary()?.bodyFatChange ?? null);
  currentMuscleMass = computed(() => this.progressSummary()?.currentMuscleMass ?? null);
  muscleMassChange = computed(() => this.progressSummary()?.muscleMassChange ?? null);
  weightChange = computed(() => this.progressSummary()?.weightChange ?? null);

  subscriptionDaysRemaining = computed(() => {
    const sub = this.profile()?.activeSubscription;
    if (!sub?.endDate) return null;
    const end = new Date(sub.endDate);
    return Math.max(0, Math.ceil((end.getTime() - this.startOfDay(new Date())) / 86400000));
  });

  lastAttendance = computed(() => {
    const dates = this.getDatesFromAttendance(this.attendances());
    if (!dates.length) return null;
    const sorted = [...dates].sort((a, b) => b.getTime() - a.getTime());
    return sorted[0];
  });

  daysSinceLastWorkout = computed(() => {
    const last = this.lastAttendance();
    if (!last) return null;
    return Math.floor((this.startOfDay(new Date()) - last.getTime()) / 86400000);
  });

  weightLogData = computed(() => {
    const logs = this.progressSummary()?.logs ?? [];
    return logs
      .map(l => ({ date: new Date(l.loggedAt), weight: l.weight }))
      .sort((a, b) => a.date.getTime() - b.date.getTime());
  });

  /** Midnight (local) of the given date — single source of truth for day math. */
  private startOfDay(d: Date): number {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x.getTime();
  }

  /** Unique check-in days (local midnight), memoized once per attendance change.
   *  ~10 derived computeds read from this instead of re-deriving from raw records. */
  private attendanceDays = computed<Date[]>(() => {
    const seen = new Set<number>();
    const out: Date[] = [];
    for (const r of this.attendances()) {
      if (!r.checkInTime) continue;
      const t = this.startOfDay(new Date(r.checkInTime));
      if (!seen.has(t)) { seen.add(t); out.push(new Date(t)); }
    }
    return out;
  });

  private getDatesFromAttendance(_records?: AttendanceRecord[]): Date[] {
    // Kept for call-site compatibility; reads the memoized, de-duped day list.
    return this.attendanceDays();
  }
}
