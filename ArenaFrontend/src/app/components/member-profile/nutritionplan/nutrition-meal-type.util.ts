/**
 * Canonical meal-type token from a value the AI may have stored in English or
 * Arabic (plans are written in whatever language the member spoke). Colour and
 * label both key off this so the page renders in the current UI language.
 */
function normalizeMealType(type: string): string | null {
  const t = (type ?? '').toLowerCase().trim();
  if (!t) return null;
  const has = (...terms: string[]) => terms.some(term => t.includes(term));
  if (has('breakfast', 'فطار', 'فطور', 'إفطار', 'افطار', 'ريوق')) return 'breakfast';
  if (has('lunch', 'غداء', 'غدا'))                                return 'lunch';
  if (has('dinner', 'عشاء', 'عشا'))                               return 'dinner';
  if (has('snack', 'سناك', 'وجبة خفيفة', 'خفيفة'))               return 'snack';
  return null;
}

export function getMealTypeColor(type: string): string {
  switch (normalizeMealType(type)) {
    case 'breakfast': return 'meal-breakfast';
    case 'lunch':     return 'meal-lunch';
    case 'dinner':    return 'meal-dinner';
    default:          return 'meal-snack';
  }
}

const MEAL_TYPE_KEY_MAP: Record<string, string> = {
  breakfast: 'nutrition.breakfast',
  lunch:     'nutrition.lunch',
  dinner:    'nutrition.dinner',
  snack:     'nutrition.snack',
};

export function translateMealType(type: string, translate: (key: string) => string): string {
  if (!type) return type;
  const token = normalizeMealType(type);
  return token ? translate(MEAL_TYPE_KEY_MAP[token]) : type;
}
