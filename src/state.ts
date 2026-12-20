// The app's data types and its one shared state object, S.
// Field names match section 5 of docs/HINAY_BUILD_SPEC.md. Keep them the same.

export type ItemType = "exam" | "deadline" | "milestone" | "session" | "event" | "block" | "change";
export type ThemeMode = "auto" | "light" | "dark";

export interface Item {
  id: string;
  type: ItemType;
  title: string;
  course: string;
  date: string; // "YYYY-MM-DD"
  time: string; // "HH:MM", or "" when Hinay picks the time
  hours: number;
  done: boolean;
  parent: string; // for a session: the id of its exam or deadline
  notes: string;
  created: number;
  end?: string;
  start?: string; // milestones: where the progress bar starts
  changeKind?: string; // "cancel" | "makeup" | "skiprest", only on type "change"
  ref?: string; // for "cancel": the id of the class
  carryCount?: number; // how many times a session was missed and moved
  missed?: string[]; // the dates it was missed on
  carriedFrom?: string;
  tentative?: boolean; // the date or time still has to be confirmed
  gcalId?: string; // Phase 3: linked Google Calendar event
}

/** What you need to create an item. Everything else gets a default when it is saved. */
export type NewItem = Pick<Item, "id" | "type" | "title" | "date"> & Partial<Item>;

export interface Settings {
  name: string;
  weekday: number; // study hours per weekday, only used until classes are added
  weekend: number;
  commute: number; // minutes
  rushCommute: number;
  cookEat: number;
  lunch: number;
  studyEnd: string; // "24:00" means midnight
  weekendStart: string;
  dinner: string;
  dinnerLen: number;
  restDay: number; // 0 = Sunday
  restStart: string;
  restEnd: string;
  pomoStudy: number;
  pomoRest: number;
  theme: ThemeMode;
  sleepBy: string; // "" = not set. These three are only used by the AI assistant.
  prioritySubjects: string;
  studyNotes: string;
}

export interface ClassSlot {
  id: string;
  day: number; // 0 = Sunday … 6 = Saturday
  title: string;
  start: string;
  end: string;
  kind?: string;
}

export interface Week {
  classes: ClassSlot[];
  wake: Record<string, string>; // day number -> "HH:MM"
}

export interface PlannerData {
  items: Item[];
  settings: Settings;
  week: Week;
}

/** What happened when missed sessions were carried over. Shown on the Today card. */
export interface CarryReport {
  date: string;
  pushed: { id: string; to: string }[];
}

export type View = "today" | "calendar" | "tasks";

export const DEFAULT_SETTINGS: Settings = {
  name: "", weekday: 2, weekend: 5, commute: 30, rushCommute: 40, cookEat: 75, lunch: 30,
  studyEnd: "24:00", weekendStart: "13:30", dinner: "19:00", dinnerLen: 60,
  restDay: 0, restStart: "14:00", restEnd: "16:00", pomoStudy: 90, pomoRest: 30, theme: "auto",
  sleepBy: "", prioritySubjects: "", studyNotes: "",
};

/** The kinds you can pick in the Add form. ("change" items come from the Schedule change form.) */
export const TYPES: Partial<Record<ItemType, string>> = {
  exam: "Exam", deadline: "Deadline", milestone: "Milestone", session: "Study session", event: "Event", block: "Busy day",
};

export const S = {
  items: [] as Item[],
  settings: { ...DEFAULT_SETTINGS },
  week: { classes: [], wake: {} } as Week,
  view: "today" as View,
  month: null as Date | null, // the month open in the calendar
  sel: null as string | null, // the day selected in the calendar
  report: null as CarryReport | null,
  version: 0, // goes up on every data change, so cached day plans know they are old
};

// storage.ts changes data and the screens must redraw afterwards. main.ts plugs the
// draw function in here, so the storage code does not need to know about the screens.
let renderer: () => void = () => {};
export function setRenderer(fn: () => void) { renderer = fn; }
export function dataChanged() { S.version++; renderer(); }
export function render() { renderer(); }
