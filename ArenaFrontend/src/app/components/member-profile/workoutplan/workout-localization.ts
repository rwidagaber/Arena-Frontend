import type { TranslateService } from '@ngx-translate/core';
import type { WorkoutDayDto, WorkoutExerciseDto } from '../../../core/models/workout';

/**
 * Exercise/plan text is stored by the AI in whichever language the member
 * used (English or Arabic), per field - this resolves every exercise field,
 * muscle group, difficulty and day name to the current UI language
 * regardless of which one it was saved in. Pulled out of WorkoutComponent
 * (verbatim logic) purely for file size; it only needs the TranslateService.
 */
export class WorkoutLocalizer {
  constructor(private readonly translate: TranslateService) {}

  isArabic(): boolean {
    return this.translate.currentLang === 'ar';
  }

  getLocalizedName(ex: WorkoutExerciseDto): string {
    if (this.isArabic()) {
      return ex.exercise?.nameAr || ex.name || ex.exercise?.name || '';
    }
    return ex.name || ex.exercise?.name || '';
  }

  getLocalizedDescription(ex: WorkoutExerciseDto): string {
    const desc = this.isArabic()
      ? (ex.exercise?.descriptionAr || ex.exercise?.description || '')
      : (ex.exercise?.description || '');
    return desc.replace(/<iframe[^>]*>.*?<\/iframe>/gi, '').trim();
  }

  getLocalizedEquipment(ex: WorkoutExerciseDto): string {
    if (this.isArabic()) {
      return ex.exercise?.equipmentAr || ex.exercise?.equipment || '';
    }
    return ex.exercise?.equipment || '';
  }

  getLocalizedInstructions(ex: WorkoutExerciseDto): string[] {
    const field = this.isArabic() ? (ex.exercise?.instructionsAr || ex.exercise?.instructions) : ex.exercise?.instructions;
    return this.parseJsonArray(field);
  }

  getLocalizedBreathing(ex: WorkoutExerciseDto): string {
    if (this.isArabic()) {
      return ex.exercise?.breathingAr || ex.exercise?.breathing || '';
    }
    return ex.exercise?.breathing || '';
  }

  getLocalizedCommonMistakes(ex: WorkoutExerciseDto): string[] {
    const field = this.isArabic() ? (ex.exercise?.commonMistakesAr || ex.exercise?.commonMistakes) : ex.exercise?.commonMistakes;
    return this.parseJsonArray(field);
  }

  getLocalizedSafetyTips(ex: WorkoutExerciseDto): string[] {
    const field = this.isArabic() ? (ex.exercise?.safetyTipsAr || ex.exercise?.safetyTips) : ex.exercise?.safetyTips;
    return this.parseJsonArray(field);
  }

  getLocalizedDifficulty(ex: WorkoutExerciseDto): string {
    if (this.isArabic()) {
      return ex.exercise?.difficultyAr || ex.exercise?.difficulty || '';
    }
    return ex.exercise?.difficulty || '';
  }

  getLocalizedCategory(ex: WorkoutExerciseDto): string {
    if (this.isArabic()) {
      return ex.exercise?.categoryAr || ex.exercise?.category || '';
    }
    return ex.exercise?.category || '';
  }

  getLocalizedPrimaryMuscles(ex: WorkoutExerciseDto): string[] {
    const field = this.isArabic() ? (ex.exercise?.primaryMusclesAr || ex.exercise?.primaryMuscles) : ex.exercise?.primaryMuscles;
    return this.parseJsonArray(field);
  }

  getLocalizedSecondaryMuscles(ex: WorkoutExerciseDto): string[] {
    const field = this.isArabic() ? (ex.exercise?.secondaryMusclesAr || ex.exercise?.secondaryMuscles) : ex.exercise?.secondaryMuscles;
    return this.parseJsonArray(field);
  }

  hasMuscles(ex: WorkoutExerciseDto): boolean {
    return this.getLocalizedPrimaryMuscles(ex).length > 0 || this.getLocalizedSecondaryMuscles(ex).length > 0;
  }

  hasEquipment(ex: WorkoutExerciseDto): boolean {
    const eq = this.getLocalizedEquipment(ex);
    return !!eq && eq.trim().toLowerCase() !== 'none';
  }

  /**
   * Canonical muscle-group token from a raw value the AI may have stored in
   * EITHER English or Arabic — it writes each plan in whatever language the
   * member spoke. Label, colour, and icon all key off this token so the page
   * renders in the current UI language regardless of how it was saved.
   */
  private normalizeMuscleGroup(group: string): string | null {
    const g = (group ?? '').toLowerCase().trim();
    if (!g) return null;
    const has = (...terms: string[]) => terms.some(term => g.includes(term));
    if (has('chest', 'صدر'))                              return 'chest';
    if (has('lat', 'back', 'ظهر'))                        return 'back';
    if (has('shoulder', 'delt', 'كتف', 'اكتاف', 'أكتاف')) return 'shoulders';
    if (has('bicep', 'بايسبس', 'ذات الرأسين'))            return 'biceps';
    if (has('tricep', 'ترايسبس', 'ثلاثية الرؤوس'))        return 'triceps';
    if (has('forearm', 'ساعد'))                           return 'forearms';
    if (has('quad', 'الفخذ الأمامي', 'فخذ أمامي'))        return 'quadriceps';
    if (has('hamstring', 'الفخذ الخلفي', 'فخذ خلفي'))     return 'hamstrings';
    if (has('glute', 'أرداف', 'ارداف', 'مؤخرة'))          return 'glutes';
    if (has('calve', 'calf', 'سمانة', 'بطة الساق'))       return 'calves';
    if (has('leg', 'أرجل', 'ارجل', 'رجل', 'الساق'))       return 'legs';
    if (has('lower ab', 'أسفل البطن', 'بطن سفلي'))        return 'lowerAbs';
    if (has('oblique', 'جانبية', 'الخصر'))                return 'obliques';
    if (has('ab', 'بطن', 'معدة'))                         return 'abs';
    if (has('core', 'جذع', 'وسط الجسم'))                  return 'core';
    if (has('arm', 'ذراع', 'اذرع', 'أذرع'))               return 'arms';
    if (has('cardio', 'كارديو', 'هوائي'))                 return 'cardio';
    if (has('full', 'كامل', 'كل الجسم'))                  return 'fullBody';
    return null;
  }

  muscleGroupIcon(group: string): string {
    switch (this.normalizeMuscleGroup(group)) {
      case 'chest':                                 return '/assets/images/body.png';
      case 'back':
      case 'glutes':                                return '/assets/images/back.png';
      case 'legs':
      case 'quadriceps':
      case 'hamstrings':
      case 'calves':                                return '/assets/images/leg.png';
      case 'shoulders':                             return '/assets/images/shoulders.png';
      case 'arms':
      case 'biceps':
      case 'triceps':
      case 'forearms':                              return '/assets/images/arm.png';
      case 'core':
      case 'abs':
      case 'obliques':
      case 'lowerAbs':                              return '/assets/images/upper-body.png';
      case 'cardio':                                return '/assets/images/heart.png';
      default:                                      return '/assets/images/human-body.png';
    }
  }

  translateMuscleGroup(group: string): string {
    const token = this.normalizeMuscleGroup(group);
    return token ? this.translate.instant('workout.muscleGroups.' + token) : group;
  }

  getMuscleGroupColor(group: string): string {
    switch (this.normalizeMuscleGroup(group)) {
      case 'chest':                                 return 'mg-chest';
      case 'back':                                  return 'mg-back';
      case 'legs':
      case 'quadriceps':
      case 'hamstrings':
      case 'glutes':
      case 'calves':                                return 'mg-legs';
      case 'shoulders':                             return 'mg-shoulder';
      case 'arms':
      case 'biceps':
      case 'triceps':
      case 'forearms':                              return 'mg-arms';
      case 'abs':
      case 'core':
      case 'obliques':
      case 'lowerAbs':                              return 'mg-core';
      case 'cardio':                                return 'mg-cardio';
      default:                                      return 'mg-default';
    }
  }

  /** Canonical difficulty token from an English- or Arabic-stored value. */
  private normalizeDifficulty(raw: string): string {
    const d = (raw ?? '').toLowerCase().trim();
    if (!d) return '';
    if (d.includes('beginner') || d.includes('مبتدئ') || d.includes('سهل'))   return 'beginner';
    if (d.includes('intermediate') || d.includes('متوسط'))                    return 'intermediate';
    if (d.includes('advanced') || d.includes('متقدم') || d.includes('صعب'))    return 'advanced';
    return '';
  }

  /** CSS modifier for the difficulty tag (beginner / intermediate / advanced). */
  difficultyClass(ex: WorkoutExerciseDto): string {
    return this.normalizeDifficulty(this.getLocalizedDifficulty(ex));
  }

  /** Difficulty label in the current UI language, whatever language it was saved in. */
  translateDifficulty(ex: WorkoutExerciseDto): string {
    const token = this.normalizeDifficulty(this.getLocalizedDifficulty(ex));
    return token ? this.translate.instant('workout.difficultyLevels.' + token) : this.getLocalizedDifficulty(ex);
  }

  private weekdayMap: Record<string, string> = {
    'sunday':    'workout.sunday',    'الأحد':    'workout.sunday',    'الاحد':    'workout.sunday',
    'monday':    'workout.monday',    'الاثنين':  'workout.monday',    'الإثنين':  'workout.monday',   'الأثنين': 'workout.monday',
    'tuesday':   'workout.tuesday',   'الثلاثاء': 'workout.tuesday',
    'wednesday': 'workout.wednesday', 'الأربعاء': 'workout.wednesday', 'الاربعاء': 'workout.wednesday',
    'thursday':  'workout.thursday',  'الخميس':   'workout.thursday',
    'friday':    'workout.friday',    'الجمعة':   'workout.friday',
    'saturday':  'workout.saturday',  'السبت':    'workout.saturday',
  };

  /**
   * Resolve a day's "focus" (the part after "Day N -") to a translation key,
   * accepting the AI's English or Arabic wording so it shows in the current UI
   * language either way.
   */
  private resolveDayFocusKey(focus: string): string | null {
    const f = (focus ?? '').toLowerCase().trim();
    if (!f) return null;
    const has = (...terms: string[]) => terms.some(term => f.includes(term));
    if (has('lower body and core', 'lower body & core', 'السفلي والجذع', 'سفلي والجذع')) return 'workout.dayFocus.lowerBodyCore';
    if (has('upper', 'الجزء العلوي', 'علوي'))  return 'workout.dayFocus.upperBody';
    if (has('lower', 'الجزء السفلي', 'سفلي'))  return 'workout.dayFocus.lowerBody';
    if (has('full', 'الجسم بالكامل', 'كامل'))  return 'workout.dayFocus.fullBody';
    if (has('push', 'دفع'))                     return 'workout.dayFocus.push';
    if (has('pull', 'سحب'))                     return 'workout.dayFocus.pull';
    if (has('leg', 'أرجل', 'ارجل', 'رجل'))     return 'workout.dayFocus.legs';
    if (has('core', 'الجذع', 'جذع'))           return 'workout.dayFocus.core';
    if (has('cardio', 'كارديو'))                return 'workout.dayFocus.cardio';
    return null;
  }

  translateDayName(dayName: string): string {
    if (!dayName) return dayName;

    const trimmed = dayName.trim();
    const lower = trimmed.toLowerCase();

    if (this.weekdayMap[lower]) {
      return this.translate.instant(this.weekdayMap[lower]);
    }

    // "Day 3 - Upper Body" / "اليوم 3 - الجزء العلوي" / "يوم 3"
    const match = trimmed.match(/^(?:day|اليوم|يوم)\s*(\d+)\s*[-:–—]?\s*(.*)$/i);
    if (match) {
      const dayNumber = match[1];
      const dayWord = this.translate.instant('workout.day');
      const focusRaw = (match[2] ?? '').trim();
      if (!focusRaw) return `${dayWord} ${dayNumber}`;
      const key = this.resolveDayFocusKey(focusRaw);
      const translatedFocus = key ? this.translate.instant(key) : focusRaw;
      return `${dayWord} ${dayNumber} - ${translatedFocus}`;
    }

    return dayName;
  }

  private weekdayOrder: Record<string, number> = {
    'saturday':  0, 'السبت':    0,
    'sunday':    1, 'الأحد':    1, 'الاحد':    1,
    'monday':    2, 'الاثنين':  2, 'الإثنين':  2, 'الأثنين': 2,
    'tuesday':   3, 'الثلاثاء': 3,
    'wednesday': 4, 'الأربعاء': 4, 'الاربعاء': 4,
    'thursday':  5, 'الخميس':   5,
    'friday':    6, 'الجمعة':   6,
  };

  private getDaySortKey(dayName: string): number {
    if (!dayName) return 999;
    const trimmed = dayName.trim().toLowerCase();

    if (this.weekdayOrder[trimmed] !== undefined) {
      return this.weekdayOrder[trimmed];
    }

    const match = trimmed.match(/^(?:day|اليوم|يوم)\s*(\d+)/);
    if (match) {
      return parseInt(match[1], 10);
    }

    return 999;
  }

  sortedDays(plan: { days?: WorkoutDayDto[] | null }): WorkoutDayDto[] {
    return [...(plan.days ?? [])].sort(
      (a, b) => this.getDaySortKey(a.dayName) - this.getDaySortKey(b.dayName)
    );
  }

  parseJsonArray(val: string | null | undefined): string[] {
    if (!val) return [];
    try {
      const trimmed = val.trim();
      if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
        return JSON.parse(trimmed);
      }
      return val.split(',').map(s => s.trim()).filter(Boolean);
    } catch {
      return [val];
    }
  }
}
