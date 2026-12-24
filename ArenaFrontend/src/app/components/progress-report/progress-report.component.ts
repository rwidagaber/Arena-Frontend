import { Component, ChangeDetectionStrategy, ChangeDetectorRef, NgZone, HostListener, inject, computed, signal, type WritableSignal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subject, Observable, switchMap, startWith, map, catchError, of, take, merge, fromEvent, filter, shareReplay } from 'rxjs';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ProgressReportService, type ProgressLogDto, type ProgressSummaryDto, type CreateProgressLogDto, type AttendanceRecord } from '../../core/services/progress-report.service';
import { MemberService } from '../../core/services/member.service';
import { RevealDirective } from './reveal.directive';
import { BodyModelComponent } from '../body-model/body-model.component';
import { calcTrend, trendIcon, formatTrendDiff, isImprovingEntry, type TrendDir, type TrendResult } from './progress-report-trend.util';
import { ProgressGamificationEngine, type GoalConfig } from './progress-gamification.engine';
import { buildProgressReportHtml, printHtmlDocument } from './progress-report-pdf';

type LoadState<T> =
  | { $state: 'loading' }
  | { $state: 'loaded'; value: T }
  | { $state: 'error' };

function toState<T>(source$: Observable<T>): Observable<LoadState<T>> {
  return source$.pipe(
    map(value => ({ $state: 'loaded' as const, value })),
    startWith({ $state: 'loading' as const }),
    catchError(() => of({ $state: 'error' as const }))
  );
}

interface MotivationalMessage {
  quoteKey: string;
  author: string;
  type: 'positive' | 'warning' | 'push' | 'neutral';
}

const QUOTES: Record<string, MotivationalMessage> = {
  positive_weight_loss: {
    quoteKey: 'progressReport.quotePositiveWeightLoss',
    author: 'Unknown',
    type: 'positive',
  },
  positive_muscle_gain: {
    quoteKey: 'progressReport.quotePositiveMuscleGain',
    author: 'Napoleon Hill',
    type: 'positive',
  },
  positive_fat_loss: {
    quoteKey: 'progressReport.quotePositiveFatLoss',
    author: 'Robin Sharma',
    type: 'positive',
  },
  positive_all: {
    quoteKey: 'progressReport.quotePositiveAll',
    author: 'Unknown',
    type: 'positive',
  },
  warning_weight_gain: {
    quoteKey: 'progressReport.quoteWarningWeightGain',
    author: 'Unknown',
    type: 'warning',
  },
  warning_fat_gain: {
    quoteKey: 'progressReport.quoteWarningFatGain',
    author: 'Unknown',
    type: 'warning',
  },
  warning_muscle_loss: {
    quoteKey: 'progressReport.quoteWarningMuscleLoss',
    author: 'Unknown',
    type: 'warning',
  },
  push_neutral: {
    quoteKey: 'progressReport.quotePushNeutral',
    author: 'Unknown',
    type: 'push',
  },
  push_stable: {
    quoteKey: 'progressReport.quotePushStable',
    author: 'Unknown',
    type: 'push',
  },
  first_entry: {
    quoteKey: 'progressReport.quoteFirstEntry',
    author: 'Unknown',
    type: 'positive',
  },
};

@Component({
  selector: 'app-progress-report',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, TranslateModule, RevealDirective, BodyModelComponent],
  templateUrl: './progress-report.component.html',
  styleUrl: './progress-report.component.scss',
})
export class ProgressReportComponent {
  private service = inject(ProgressReportService);
  private member = inject(MemberService);
  private cdr = inject(ChangeDetectorRef);
  private zone = inject(NgZone);
  private translate = inject(TranslateService);

  /** Shared member-profile stream (DB) — source for member id and target weight. */
  private profile$ = this.member.getProfile().pipe(
    catchError(() => of(null)),
    shareReplay(1)
  );

  protected Math = Math;

  constructor() {
    // Target weight is sourced from the member profile (DB); no local storage.
    this.profile$.subscribe(p => {
      if (p?.targetWeight != null && p.targetWeight > 0) {
        this.profileTargetWeight.set(p.targetWeight);
      }
    });
  }

  private refresh$ = new Subject<void>();

  private visibilityRefresh$ = fromEvent(document, 'visibilitychange').pipe(
    filter(() => document.visibilityState === 'visible')
  );

  progressSummaryState$ = merge(this.refresh$, this.visibilityRefresh$).pipe(
    startWith(undefined),
    switchMap(() =>
      this.service.getProgress().pipe(
        map(value => ({ $state: 'loaded' as const, value })),
        startWith({ $state: 'loading' as const }),
        catchError(() => of({ $state: 'error' as const }))
      )
    )
  );

  attendancesState$ = merge(this.refresh$, this.visibilityRefresh$).pipe(
    startWith(undefined),
    switchMap(() => this.profile$.pipe(
      switchMap(p => {
        const id = p?.memberProfileId || p?.id || '';
        return id
          ? toState(this.service.getAttendances(id))
          : of({ $state: 'loaded' as const, value: [] as AttendanceRecord[] });
      })
    ))
  );

  private summarySignal = toSignal(this.progressSummaryState$, { requireSync: true });

  private get summary(): ProgressSummaryDto | null {
    const s = this.summarySignal();
    if (s.$state !== 'loaded') return null;
    return s.value;
  }

  /** Logs sorted newest -> oldest; every consumer below assumes this order. */
  private get logs(): ProgressLogDto[] {
    return [...(this.summary?.logs ?? [])]
      .sort((a, b) => +new Date(b.loggedAt) - +new Date(a.loggedAt));
  }

  protected currentWeight = computed(() => this.summary?.currentWeight ?? null);
  protected currentBodyFat = computed(() => this.summary?.currentBodyFat ?? null);
  protected currentMuscleMass = computed(() => this.summary?.currentMuscleMass ?? null);
  protected weightChange = computed(() => this.summary?.weightChange ?? null);
  protected bodyFatChange = computed(() => this.summary?.bodyFatChange ?? null);
  protected muscleMassChange = computed(() => this.summary?.muscleMassChange ?? null);
  protected totalLogs = computed(() => this.logs.length);

  // ── 3D body model inputs ──
  /** Profile snapshot for gender/height that drive the 3D body. */
  protected bodyProfile = toSignal(this.profile$, { initialValue: null });
  protected bodyGender = computed(() => this.bodyProfile()?.gender ?? null);
  protected bodyHeight = computed<number | null>(() => {
    const h = this.bodyProfile()?.height;
    return h != null ? Number(h) : null;
  });
  protected bodyLogs = computed(() => this.summary?.logs ?? []);
  protected bodyTargetWeight = computed<number | null>(() => {
    const t = this.bodyProfile()?.targetWeight;
    return t != null ? Number(t) : null;
  });

  protected daysSinceFirstLog = computed(() => {
    const entries = this.logs;
    if (entries.length === 0) return null;
    const first = new Date(entries[entries.length - 1].loggedAt);
    const now = new Date();
    const diff = Math.floor((now.getTime() - first.getTime()) / (1000 * 60 * 60 * 24));
    return Math.max(1, diff);
  });

  protected trend = computed<TrendResult | null>(() => {
    const entries = this.logs;
    if (entries.length < 2) return null;
    return calcTrend(entries);
  });

  protected message = computed<MotivationalMessage>(() => {
    const s = this.summarySignal();
    if (s.$state !== 'loaded') return { quoteKey: 'progressReport.quoteLoading', author: '', type: 'neutral' };
    const entries = s.value.logs;
    if (entries.length <= 1) return QUOTES['first_entry'];
    const trend = this.trend();
    if (!trend) return QUOTES['push_neutral'];
    if (trend.weight === 'up' && trend.bodyFat !== 'down' && trend.muscleMass !== 'up') return QUOTES['warning_weight_gain'];
    if (trend.bodyFat === 'up' && trend.weight !== 'down') return QUOTES['warning_fat_gain'];
    if (trend.muscleMass === 'down') return QUOTES['warning_muscle_loss'];
    if (trend.weight === 'down' && trend.bodyFat === 'down') return QUOTES['positive_weight_loss'];
    if (trend.muscleMass === 'up') return QUOTES['positive_muscle_gain'];
    return QUOTES['push_stable'];
  });

  /** Chronological (oldest → newest) values for one metric, nulls dropped. */
  private seriesValues(key: 'weight' | 'bodyFat' | 'muscleMass'): number[] {
    const chrono = [...this.logs].reverse();
    return chrono
      .map(e => (key === 'weight' ? e.weight : key === 'bodyFat' ? e.bodyFat : e.muscleMass))
      .filter((v): v is number => v != null);
  }

  /** Builds a tiny sparkline (line + filled area) sized to a 100×28 viewBox. */
  private buildSpark(values: number[], w = 100, h = 28, pad = 3): { line: string; area: string } | null {
    if (values.length < 2) return null;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min || 1;
    const pts = values.map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - pad - ((v - min) / range) * (h - 2 * pad);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const line = pts.join(' ');
    const firstX = pts[0].split(',')[0];
    const lastX = pts[pts.length - 1].split(',')[0];
    return { line, area: `${firstX},${h} ${line} ${lastX},${h}` };
  }

  protected weightSpark = computed(() => this.buildSpark(this.seriesValues('weight')));
  protected bodyFatSpark = computed(() => this.buildSpark(this.seriesValues('bodyFat')));
  protected muscleSpark = computed(() => this.buildSpark(this.seriesValues('muscleMass')));

  /** Timeline progressive disclosure: collapsed shows the latest few entries. */
  protected timelineExpanded = signal(false);
  protected readonly timelineCollapsedCount = 3;
  protected visibleLogs = computed(() => {
    const logs = this.logs;
    return this.timelineExpanded() ? logs : logs.slice(0, this.timelineCollapsedCount);
  });
  toggleTimeline(): void {
    this.timelineExpanded.update(v => !v);
  }

  protected showForm = signal(false);
  protected saving = signal(false);
  protected formError = signal('');
  protected formWeight = signal<number | null>(null);
  protected formBodyFat = signal<number | null>(null);
  protected formMuscleMass = signal<number | null>(null);

  /** Edit/delete state. Each entry may be edited only once (tracked client-side). */
  protected editingId = signal<string | null>(null);
  protected editedIds = signal<Set<string>>(new Set<string>());
  protected confirmDeleteId = signal<string | null>(null);
  protected deleting = signal(false);

  protected isEdited(id: string): boolean { return this.editedIds().has(id); }
  protected isEditable(id: string): boolean { return !this.editedIds().has(id); }

  protected showGoalForm = signal(false);
  protected goalFormWeight = signal<number | null>(null);
  protected goalFormStart = signal<number | null>(null);

  /** Target weight from the member profile (DB). */
  private profileTargetWeight = signal<number | null>(null);

  /** Start weight derived from the earliest progress log (DB). */
  private goalStartWeight = computed(() => {
    const chrono = [...this.logs].reverse();
    return chrono[0]?.weight ?? this.currentWeight() ?? null;
  });

  /** Goal config sourced entirely from the DB: target = profile, start = first log. */
  protected goalConfig = computed<GoalConfig | null>(() => {
    const target = this.profileTargetWeight();
    if (target == null || target <= 0) return null;
    const start = this.goalStartWeight();
    if (start == null) return null;
    return { targetWeight: target, startWeight: start };
  });

  /** Week-over-week data (last 7 days vs previous 7 days) */
  protected weeklyComparison = computed(() => {
    const entries = this.logs;
    if (entries.length < 4) return null;
    const now = Date.now();
    const weekAgo = now - 7 * 86400000;
    const twoWeeksAgo = now - 14 * 86400000;
    const recent = entries.filter(e => new Date(e.loggedAt).getTime() > weekAgo);
    const prev = entries.filter(e => {
      const t = new Date(e.loggedAt).getTime();
      return t > twoWeeksAgo && t <= weekAgo;
    });
    if (recent.length === 0 || prev.length === 0) return null;
    const avgRecent = recent.reduce((s, e) => s + e.weight, 0) / recent.length;
    const avgPrev = prev.reduce((s, e) => s + e.weight, 0) / prev.length;
    return { avgRecent, avgPrev, change: avgRecent - avgPrev };
  });

  /** Progress ring towards goal (0–100) */
  protected goalProgress = computed(() => {
    const goal = this.goalConfig();
    const cur = this.currentWeight();
    if (!goal || cur == null) return null;
    const total = goal.startWeight - goal.targetWeight;
    if (Math.abs(total) < 0.5) return 0;
    const done = goal.startWeight - cur;
    const pct = Math.round((done / total) * 100);
    return Math.max(0, Math.min(100, pct));
  });

  /** Estimated time to reach the goal based on the average daily rate of change. */
  protected goalEta = computed<{ state: 'reached' | 'off' | 'eta'; days: number } | null>(() => {
    const goal = this.goalConfig();
    const cur = this.currentWeight();
    const logs = this.logs;
    if (!goal || cur == null || logs.length < 2) return null;
    const chrono = [...logs].reverse();
    const first = chrono[0];
    const last = chrono[chrono.length - 1];
    const days = (new Date(last.loggedAt).getTime() - new Date(first.loggedAt).getTime()) / 86400000;
    if (days < 1) return null;
    const ratePerDay = (last.weight - first.weight) / days;
    const remaining = goal.targetWeight - cur;
    if (Math.abs(remaining) < 0.1) return { state: 'reached', days: 0 };
    if (ratePerDay === 0 || Math.sign(ratePerDay) !== Math.sign(remaining)) return { state: 'off', days: 0 };
    const d = Math.ceil(remaining / ratePerDay);
    if (d <= 0 || d > 3650) return null;
    return { state: 'eta', days: d };
  });

  /** Personal records ("PRs") derived from the existing log history. */
  protected personalRecords = computed<{ key: string; icon: string; value: string; unit?: string; tone?: 'up' | 'down' }[]>(() => {
    const logs = this.logs;
    if (logs.length === 0) return [];
    const weights = logs.map(l => l.weight);
    const muscles = logs.map(l => l.muscleMass).filter((v): v is number => v != null);
    const fats = logs.map(l => l.bodyFat).filter((v): v is number => v != null);
    const chrono = [...logs].reverse();
    const totalChange = +(chrono[chrono.length - 1].weight - chrono[0].weight).toFixed(1);
    const days = this.daysSinceFirstLog();
    const recs: { key: string; icon: string; value: string; unit?: string; tone?: 'up' | 'down' }[] = [
      { key: 'progressReport.recEntries', icon: 'fa-clipboard-list', value: String(logs.length) },
    ];
    if (days != null) recs.push({ key: 'progressReport.recDays', icon: 'fa-calendar-days', value: String(days), unit: 'progressReport.unitDays' });
    recs.push({ key: 'progressReport.recLowestWeight', icon: 'fa-weight-scale', value: Math.min(...weights).toFixed(1), unit: 'progressReport.unitKg' });
    if (logs.length >= 2) {
      recs.push({ key: 'progressReport.recTotalChange', icon: 'fa-arrows-down-to-line', value: (totalChange > 0 ? '+' : '') + totalChange, unit: 'progressReport.unitKg', tone: totalChange <= 0 ? 'down' : 'up' });
    }
    if (muscles.length) recs.push({ key: 'progressReport.recPeakMuscle', icon: 'fa-dumbbell', value: Math.max(...muscles).toFixed(1), unit: 'progressReport.unitKg' });
    if (fats.length) recs.push({ key: 'progressReport.recLowestFat', icon: 'fa-fire-flame-curved', value: Math.min(...fats).toFixed(1), unit: 'progressReport.unitPercent' });
    return recs;
  });

  /** Downloads the full log history as a PDF via the browser's print dialog. */
  exportPdf(): void {
    const logs = this.logs;
    if (!logs.length) return;

    const html = buildProgressReportHtml({
      logs,
      goal: this.goalConfig(),
      goalProgressPct: this.goalProgress(),
      currentWeight: this.currentWeight(),
      currentBodyFat: this.currentBodyFat(),
      currentMuscleMass: this.currentMuscleMass(),
    });
    printHtmlDocument(html);
  }

  /** Achievements, momentum score, XP/level and live challenges - see progress-gamification.engine.ts. */
  private gamification = new ProgressGamificationEngine({
    logs: () => this.logs,
    summary: () => this.summary,
    trend: this.trend,
    goalConfig: this.goalConfig,
    daysSinceFirstLog: this.daysSinceFirstLog,
    isImproving: isImprovingEntry,
  });

  protected achievements = this.gamification.achievements;
  protected unlockedAchievements = this.gamification.unlockedAchievements;
  protected momentumScore = this.gamification.momentumScore;
  protected momentumTier = this.gamification.momentumTier;
  protected momentumTrend = this.gamification.momentumTrend;
  protected readonly momentumCirc = this.gamification.momentumCirc;
  protected momentumOffset = this.gamification.momentumOffset;

  /** Tap-to-reveal breakdown of how the momentum score is composed. */
  protected momentumOpen = signal(false);
  toggleMomentum(): void {
    this.momentumOpen.update(v => !v);
  }
  protected momentumBreakdown = this.gamification.momentumBreakdown;

  protected xp = this.gamification.xp;
  protected level = this.gamification.level;
  protected xpIntoLevel = this.gamification.xpIntoLevel;
  protected xpForLevel = this.gamification.xpForLevel;
  protected xpPct = this.gamification.xpPct;
  protected levelTitle = this.gamification.levelTitle;
  protected activeChallenges = this.gamification.activeChallenges;

  /** Closes whichever modal is open when Escape is pressed. */
  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.showForm()) this.closeForm();
    else if (this.showGoalForm()) this.closeGoalForm();
  }

  private lockScroll(lock: boolean): void {
    document.body.style.overflow = lock ? 'hidden' : '';
  }

  openForm(): void {
    this.editingId.set(null);
    this.formWeight.set(null);
    this.formBodyFat.set(null);
    this.formMuscleMass.set(null);
    this.formError.set('');
    this.lockScroll(true);
    this.zone.run(() => {
      this.showForm.set(true);
      this.cdr.markForCheck();
    });
  }

  /** Opens the modal pre-filled to edit an existing entry (only if it hasn't been edited yet). */
  openEditForm(entry: ProgressLogDto): void {
    if (!this.isEditable(entry.id)) return;
    this.editingId.set(entry.id);
    this.formWeight.set(entry.weight);
    this.formBodyFat.set(entry.bodyFat);
    this.formMuscleMass.set(entry.muscleMass);
    this.formError.set('');
    this.lockScroll(true);
    this.zone.run(() => {
      this.showForm.set(true);
      this.cdr.markForCheck();
    });
  }

  closeForm(): void {
    this.lockScroll(false);
    this.zone.run(() => {
      this.showForm.set(false);
      this.editingId.set(null);
      this.cdr.markForCheck();
    });
  }

  requestDelete(id: string): void { this.confirmDeleteId.set(id); }
  cancelDelete(): void { this.confirmDeleteId.set(null); }
  confirmDelete(id: string): void {
    this.deleting.set(true);
    this.service.deleteProgressEntry(id).pipe(take(1)).subscribe({
      next: () => {
        this.deleting.set(false);
        this.confirmDeleteId.set(null);
        if (this.editedIds().has(id)) {
          const next = new Set(this.editedIds());
          next.delete(id);
          this.editedIds.set(next);
        }
        this.refresh$.next();
      },
      error: () => { this.deleting.set(false); },
    });
  }

  onWeightInput(value: string): void {
    if (value == null || value.trim() === '') { this.formWeight.set(null); return; }
    const num = parseFloat(value.replace(/,/g, '.'));
    this.formWeight.set(isNaN(num) ? null : num);
  }

  onBodyFatInput(value: string): void {
    if (value == null || value.trim() === '') { this.formBodyFat.set(null); return; }
    const num = parseFloat(value.replace(/,/g, '.'));
    this.formBodyFat.set(isNaN(num) ? null : num);
  }

  onMuscleMassInput(value: string): void {
    if (value == null || value.trim() === '') { this.formMuscleMass.set(null); return; }
    const num = parseFloat(value.replace(/,/g, '.'));
    this.formMuscleMass.set(isNaN(num) ? null : num);
  }

  /** Increment/decrement a numeric field via the custom stepper, keeping the input and signal in sync. */
  applyStep(input: HTMLInputElement, delta: number, min: number, max: number, sig: WritableSignal<number | null>): void {
    const parsed = parseFloat((input.value || '').replace(/,/g, '.'));
    const base = isNaN(parsed) ? 0 : parsed;
    const next = Math.min(max, Math.max(min, Math.round((base + delta) * 10) / 10));
    input.value = String(next);
    sig.set(next);
  }

  submitEntry(): void {
    const weight = this.formWeight();
    if (!weight || weight <= 0) {
      this.formError.set(this.translate.instant('progressReport.errValidWeight'));
      return;
    }
    this.saving.set(true);
    this.formError.set('');

    const dto: CreateProgressLogDto = {
      weight,
      bodyFat: this.formBodyFat(),
      muscleMass: this.formMuscleMass(),
    };

    const editId = this.editingId();
    // The backend has no update endpoint, so an edit = delete the old entry then create a new one.
    const request$ = editId
      ? this.service.deleteProgressEntry(editId).pipe(switchMap(() => this.service.createProgressEntry(dto)))
      : this.service.createProgressEntry(dto);

    request$.pipe(take(1)).subscribe({
      next: (created: ProgressLogDto) => {
        this.saving.set(false);
        if (editId) {
          const next = new Set(this.editedIds());
          next.delete(editId);
          if (created?.id) next.add(created.id);
          this.editedIds.set(next);
        }
        this.lockScroll(false);
        this.showForm.set(false);
        this.editingId.set(null);
        this.refresh$.next();
      },
      error: (err: unknown) => {
        this.saving.set(false);
        const msg = err instanceof Error ? err.message : this.translate.instant('progressReport.errSaveFailed');
        this.formError.set(msg);
      },
    });
  }

  openGoalForm(): void {
    const cur = this.currentWeight();
    this.goalFormWeight.set(null);
    this.goalFormStart.set(cur);
    this.formError.set('');
    this.lockScroll(true);
    this.zone.run(() => {
      this.showGoalForm.set(true);
      this.cdr.markForCheck();
    });
  }

  /** Opens the goal modal pre-filled with the current goal for editing. */
  editGoal(): void {
    this.goalFormWeight.set(this.profileTargetWeight());
    this.goalFormStart.set(this.goalStartWeight());
    this.formError.set('');
    this.lockScroll(true);
    this.zone.run(() => {
      this.showGoalForm.set(true);
      this.cdr.markForCheck();
    });
  }

  closeGoalForm(): void {
    this.lockScroll(false);
    this.zone.run(() => {
      this.showGoalForm.set(false);
      this.cdr.markForCheck();
    });
  }

  onGoalWeightInput(value: string): void {
    if (value === '' || value == null) { this.goalFormWeight.set(null); return; }
    const num = parseFloat(value);
    this.goalFormWeight.set(isNaN(num) ? null : num);
  }

  onGoalStartInput(value: string): void {
    if (value === '' || value == null) { this.goalFormStart.set(null); return; }
    const num = parseFloat(value);
    this.goalFormStart.set(isNaN(num) ? null : num);
  }

  saveGoal(): void {
    const target = this.goalFormWeight();
    if (!target || target <= 0) {
      this.formError.set(this.translate.instant('progressReport.errValidValues'));
      return;
    }
    // Target weight is persisted to the DB; the ring's start weight is derived
    // from the earliest progress log, so the goal survives reloads with no local storage.
    const prev = this.profileTargetWeight();
    this.profileTargetWeight.set(target); // optimistic
    this.member.updateProfile({ targetWeight: target }).subscribe({
      next: () => {
        this.lockScroll(false);
        this.showGoalForm.set(false);
      },
      error: (err) => {
        // Revert and SURFACE the real reason instead of failing silently. The
        // common cause is the backend rejecting profile updates (400) when the
        // member has no active subscription — see ProfileService.UpdateProfileAsync.
        this.profileTargetWeight.set(prev);
        const e = err?.error;
        const msg = Array.isArray(e) ? e.join(', ') : typeof e === 'string' ? e : e?.message ?? err?.message;
        console.error('Goal save failed:', err?.status, e);
        this.formError.set(msg || this.translate.instant('progressReport.errValidValues'));
      },
    });
  }

  clearGoal(): void {
    const prev = this.profileTargetWeight();
    this.profileTargetWeight.set(null); // optimistic
    this.member.updateProfile({ targetWeight: 0 }).subscribe({
      next: () => {},
      error: (err) => {
        this.profileTargetWeight.set(prev);
        console.error('Goal clear failed:', err?.status, err?.error);
      },
    });
  }

  protected trendIcon(dir: TrendDir): string {
    return trendIcon(dir);
  }

  protected formatDiff(val: number): string {
    return formatTrendDiff(val);
  }

  protected isImproving(current: ProgressLogDto, previous: ProgressLogDto): boolean {
    return isImprovingEntry(current, previous);
  }
}
