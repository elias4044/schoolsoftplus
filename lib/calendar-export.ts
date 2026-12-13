export const categories = {
  fetchLessons: 'Lessons',
  fetchCalendarEvents: 'Calendar events',
  fetchTimeBookings: 'Booked times',
  fetchAssignments: 'Assignments',
  fetchPlannings: 'Lesson plans',
  fetchLunchMenu: 'Lunch menu',
  fetchLeavePickup: 'Leave and pickup',
} as const;
export type CalendarSettings = { id: number } & Record<keyof typeof categories, boolean>;
export type Subscription = { id: number; description: string; url: string };
