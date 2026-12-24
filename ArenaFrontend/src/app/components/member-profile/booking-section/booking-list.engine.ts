import { computed, Signal } from '@angular/core';
import type { BookingDto } from '../../../core/models/booking';

export interface BookingListDeps {
  bookings: () => BookingDto[];
  upcomingPage: Signal<number>;
  pastPage: Signal<number>;
  pageSize: number;
}

function bookingTime(b: BookingDto): number {
  try {
    const datePart = b.bookingDate.split('T')[0];
    const timePart = b.startTime || '00:00';
    return new Date(`${datePart}T${timePart}`).getTime();
  } catch {
    return 0;
  }
}

/**
 * Splits the member's bookings into upcoming/past lists and paginates each.
 * Pulled out of BookingSection (verbatim logic, same computed()s) purely for
 * file size; it still reads the component's own signals via `deps`.
 */
export class BookingListEngine {
  constructor(private readonly deps: BookingListDeps) {}

  upcomingBookings = computed(() => {
    const now = Date.now();
    const filtered = this.deps.bookings().filter(b => {
      const isConfirmed = b.status === 1 || b.status === '1' || b.status === 'Confirmed';
      if (!isConfirmed) return false;
      try {
        const bDateTime = new Date(`${b.bookingDate.split('T')[0]}T${b.startTime}`);
        return bDateTime.getTime() > now;
      } catch {
        return true;
      }
    });
    return filtered.sort((a, b) => bookingTime(b) - bookingTime(a));
  });

  pastBookings = computed(() => {
    const now = Date.now();
    const filtered = this.deps.bookings().filter(b => {
      const isCancelled = b.status === 2 || b.status === '2' || b.status === 'Cancelled';
      if (isCancelled) return true; // Cancelled bookings always appear in history
      const isExpired = b.status === 4 || b.status === '4' || b.status === 'Expired';
      if (isExpired) return true; // Expired bookings always appear in history
      const isConfirmedOrCompleted =
        b.status === 1 || b.status === '1' || b.status === 'Confirmed' ||
        b.status === 3 || b.status === '3' || b.status === 'Completed';
      if (!isConfirmedOrCompleted) return false; // Hide Pending/Unknown from history
      try {
        const bDateTime = new Date(`${b.bookingDate.split('T')[0]}T${b.startTime}`);
        return bDateTime.getTime() <= now;
      } catch {
        return false;
      }
    });
    return filtered.sort((a, b) => bookingTime(b) - bookingTime(a));
  });

  upcomingPageCount = computed(() =>
    Math.max(1, Math.ceil(this.upcomingBookings().length / this.deps.pageSize))
  );
  pastPageCount = computed(() =>
    Math.max(1, Math.ceil(this.pastBookings().length / this.deps.pageSize))
  );

  pagedUpcoming = computed(() => {
    const page = Math.min(this.deps.upcomingPage(), this.upcomingPageCount());
    const start = (page - 1) * this.deps.pageSize;
    return this.upcomingBookings().slice(start, start + this.deps.pageSize);
  });

  pagedPast = computed(() => {
    const page = Math.min(this.deps.pastPage(), this.pastPageCount());
    const start = (page - 1) * this.deps.pageSize;
    return this.pastBookings().slice(start, start + this.deps.pageSize);
  });

  /** Array of page numbers for template @for loops */
  upcomingPages = computed(() =>
    Array.from({ length: this.upcomingPageCount() }, (_, i) => i + 1)
  );
  pastPages = computed(() =>
    Array.from({ length: this.pastPageCount() }, (_, i) => i + 1)
  );
}
