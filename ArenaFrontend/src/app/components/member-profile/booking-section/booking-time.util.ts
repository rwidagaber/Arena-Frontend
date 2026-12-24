/** Pure time helpers for the booking slot picker; no component state. */

/** Hourly slot strings ("HH:00:00") between openTime and closeTime, handling shifts that cross midnight. */
export function generateSlots(openTime: string, closeTime: string): string[] {
  const slots: string[] = [];
  const [openH] = openTime.split(':').map(Number);
  const [closeH] = closeTime.split(':').map(Number);

  if (closeH < openH) {
    // Shift crosses midnight
    for (let h = openH; h < 24; h++) {
      slots.push(`${String(h).padStart(2, '0')}:00:00`);
    }
    for (let h = 0; h <= closeH; h++) {
      slots.push(`${String(h).padStart(2, '0')}:00:00`);
    }
  } else {
    // Normal shift
    for (let h = openH; h < closeH; h++) {
      slots.push(`${String(h).padStart(2, '0')}:00:00`);
    }
  }
  return slots;
}

export function getEgyptTime(): Date {
  const now = new Date();
  const utc = now.getTime() + (now.getTimezoneOffset() * 60000);
  return new Date(utc + (3600000 * 3));
}

export function formatSlotTime(slot: string, lang: string): string {
  const [hStr] = slot.split(':');
  let hours = parseInt(hStr, 10);

  let ampm = hours >= 12 ? 'PM' : 'AM';
  if (lang === 'ar') {
    ampm = hours >= 12 ? 'م' : 'ص';
  }

  hours = hours % 12;
  hours = hours ? hours : 12;
  return `${hours}:00 ${ampm}`;
}
