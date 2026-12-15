import axios from "axios";
import ical from "node-ical";

export function validateFeedURL(input) {
    if (typeof input !== "string") {
        throw new TypeError("URL must be a string");
    }

    if (input.length > 2048) {
        throw new Error("Invalid UW Canvas Calendar Feed URL");
    }

    if (/[\r\t\x00-\x08\x0b\x0c\x0e-\x1f]/.test(input)) {
        throw new Error("Invalid UW Canvas Calendar Feed URL");
    }

    const cleaned = input.trim().replace(/^webcal:\/\//i, "https://");

    if (cleaned.length === 0) {
        throw new Error("Invalid UW Canvas Calendar Feed URL");
    }

    if (!cleaned.startsWith("https://")) {
        throw new Error("Invalid UW Canvas Calendar Feed URL");
    }

    if (cleaned.includes("@")) {
        throw new Error("Invalid UW Canvas Calendar Feed URL");
    }

    if (/:(\d+)?\//.test(cleaned.split("://")[1])) {
        throw new Error("Invalid UW Canvas Calendar Feed URL");
    }

    if (/%/.test(cleaned.split("://")[1].split("/")[0])) {
        throw new Error("Invalid UW Canvas Calendar Feed URL");
    }

    let url;
    try {
        url = new URL(cleaned);
    } catch {
        throw new Error("Invalid UW Canvas Calendar Feed URL");
    }

    if (url.protocol !== "https:") {
        throw new Error("Invalid UW Canvas Calendar Feed URL");
    }

    if (url.hostname !== "canvas.uw.edu") {
        throw new Error("Invalid UW Canvas Calendar Feed URL");
    }

    if (url.port) {
        throw new Error("Invalid UW Canvas Calendar Feed URL");
    }

    if (url.username || url.password) {
        throw new Error("Invalid UW Canvas Calendar Feed URL");
    }

    if (url.search || url.hash) {
        throw new Error("Invalid UW Canvas Calendar Feed URL");
    }

    if (!/^\/feeds\/calendars\/user_[a-zA-Z0-9_-]+\.ics$/.test(url.pathname)) {
        throw new Error("Invalid UW Canvas Calendar Feed URL");
    }

    return url.toString();
}

function getDateKey(date, timeZone) {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(date);
    const values = Object.fromEntries(parts.map(part => [part.type, part.value]));

    return `${values.year}-${values.month}-${values.day}`;
}

function getTomorrowDateKey(now) {
    const [year, month, day] = getDateKey(now, "America/Los_Angeles")
        .split("-")
        .map(Number);
    const tomorrow = new Date(Date.UTC(year, month - 1, day + 1));

    return tomorrow.toISOString().slice(0, 10);
}

// Canvas feed summaries end with the course context in brackets,
// e.g. "Assignment: Quiz 3 [CSS 360 A]".
export function getCourseName(summary) {
    const match = /\[([^\][]+)\]\s*$/.exec(String(summary || ""));
    return match ? match[1].trim() : "";
}

function stripCourseName(summary) {
    return String(summary || "").replace(/\s*\[[^\][]+\]\s*$/, "").trim();
}

// Compare course names ignoring case and whitespace,
// so "css360" matches "CSS 360 A".
function normalizeCourse(value) {
    return String(value || "").toLowerCase().replace(/\s+/g, "");
}

export async function getUpcomingEvents(
    feedURL,
    { excludeAssignments = false,
      assignmentsOnly = false,
      tomorrowOnly = false,
      numberOfDays = 14,
      now = new Date(),
      course = null,
      completedIds = null,
    } = {}
) {
    const calendar = await fetchMissingAssignmentsCalendar(feedURL);

    if (!Number.isInteger(numberOfDays) || numberOfDays < 1) {
        throw new Error("numberOfDays must be a positive integer");
    }
    const end = new Date(
        now.getTime() + numberOfDays * 86400000
    );

    const tomorrowDateKey = tomorrowOnly ? getTomorrowDateKey(now) : null;
    const courseFilter = course ? normalizeCourse(course) : null;
    const upcoming = [];
    const completed = completedIds === null ? null : new Set(completedIds);

    for (const event of Object.values(calendar)) {
        if (event.type !== "VEVENT" || !event.start) continue;

        const uid = String(event.uid || "");
        const isAssignment = isAssignmentEvent(event);
        if ((assignmentsOnly && !isAssignment) ||
            (excludeAssignments && isAssignment)) continue;
        if (assignmentsOnly && completed && (!uid || completed.has(uid))) continue;

        const occurrences = event.rrule ? ical.expandRecurringEvent(event, {
            from: assignmentsOnly && completed ? new Date(now.getTime() - 86400000) : now,
            to: end
        }) : [event];

        for (const occurrence of occurrences) {
            const start = occurrence.start || event.start;
            const timestamp = new Date(start).getTime();

            const allDay = Boolean(occurrence.isFullDay || start.dateOnly);
            const isTodayAllDay = assignmentsOnly && completed && allDay &&
                getDateKey(new Date(timestamp), "UTC") ===
                getDateKey(now, "America/Los_Angeles");
            if ((!isTodayAllDay && timestamp < now.getTime()) || timestamp > end.getTime()) continue;
            if (
                tomorrowOnly &&
                getDateKey(
                    new Date(timestamp),
                    allDay ? "UTC" : "America/Los_Angeles"
                ) !== tomorrowDateKey
            ) {
                continue;
            }

            const summary = String(occurrence.summary || event.summary || "");
            const courseName = getCourseName(summary);

            if (courseFilter &&
                !normalizeCourse(courseName).includes(courseFilter)) {
                continue;
            }

            const item = {
                title: stripCourseName(assignmentsOnly && completed
                    ? summary.replace(/^assignment\s*:\s*/i, "") : summary) || "Untitled event",
                type: isAssignment ? "assignment" : "event",
                courseName,
                location: occurrence.location || event.location || "",
                start: timestamp,
                allDay
            };
            if (assignmentsOnly && completed) item.id = uid;
            upcoming.push(item);
        }
    }

    return upcoming.sort((a, b) => a.start - b.start);
}

// --- Missing assignments ---

export class CanvasFeedError extends Error {
    constructor(message) {
        super(message);
        this.name = "CanvasFeedError";
    }
}

async function fetchMissingAssignmentsCalendar(feedURL) {
    let response;

    try {
        response = await axios.get(feedURL, {
            responseType: "text",
            timeout: 10000,
            maxRedirects: 0,
            maxContentLength: 1024 * 1024,
            headers: { Accept: "text/calendar" }
        });
    } catch (error) {
        if (error.code === "ECONNABORTED" ||
            error.code === "ETIMEDOUT") {
            throw new CanvasFeedError(
                "Canvas connection timed out. Please try again."
            );
        }

        throw new CanvasFeedError(
            "Unable to connect to Canvas. Please try again."
        );
    }

    const text = response.data;

    if (text == null ||
        (typeof text === "string" && !text.trim())) {
        throw new CanvasFeedError(
            "Canvas returned an empty response."
        );
    }

    if (typeof text !== "string" ||
        !text.includes("BEGIN:VCALENDAR") ||
        !text.includes("END:VCALENDAR")) {
        throw new CanvasFeedError(
            "Invalid calendar feed. Please check your Canvas URL."
        );
    }

    try {
        return ical.sync.parseICS(text);
    } catch {
        throw new CanvasFeedError(
            "Unable to read the Canvas calendar."
        );
    }
}

// node-ical parses "URL;VALUE=URI:..." (the form real Canvas feeds use) into
// { params, val } rather than a plain string.
function getEventURL(event) {
    const value = event.url;
    return String((typeof value === "object" && value ? value.val : value) || "");
}

// Canvas feeds contain both assignments and ordinary calendar events.
// Prefer Canvas assignment markers over course names or due dates, which
// can also appear on class meetings and other events.
function isAssignmentEvent(event) {
    const title = String(event.summary || "");
    const url = getEventURL(event);
    const description = String(event.description || "");
    const uid = String(event.uid || "");

    return (
        /^assignment\s*:/i.test(title) ||
        /\/(?:assignments|quizzes)\//i.test(url) ||
        /\/(?:assignments|quizzes)\//i.test(description) ||
        /#(?:assignment|assignment_override|sub_assignment|quiz)_\d+/i.test(url) ||
        /(?:^|[-_])(?:assignment|quiz|sub-assignment)(?:[-_@.]|$)/i.test(uid)
    );
}

// Only link back to Canvas itself, never to an arbitrary URL from the feed.
// A real feed points at the calendar page
// (calendar?include_contexts=course_<c>#assignment_<a>), so turn that into a
// direct link to the assignment.
function getCanvasURL(event) {
    try {
        const url = new URL(getEventURL(event));
        if (url.protocol !== "https:" || url.hostname !== "canvas.uw.edu") {
            return "";
        }

        // A port or credentials mean this is not a normal Canvas link.
        if (url.port || url.username || url.password) {
            return "";
        }

        const course = /^course_(\d+)$/.exec(url.searchParams.get("include_contexts") || "")?.[1];
        const assignment = /^#assignment_(\d+)$/.exec(url.hash)?.[1];

        return course && assignment
            ? `https://canvas.uw.edu/courses/${course}/assignments/${assignment}`
            : url.toString();
    } catch {
        return "";
    }
}

// A Canvas .ics feed has due dates but no submission status, so an
// assignment counts as missing once its due date has passed and the user
// has not marked it done.
export function findMissingAssignments(
    calendar,
    { now = new Date(), completedIds = [], lookbackDays = 14 } = {}
) {
    if (!Number.isInteger(lookbackDays) || lookbackDays < 1) {
        throw new Error("lookbackDays must be a positive integer");
    }

    const completed = new Set(completedIds);
    const start = now.getTime() - lookbackDays * 86400000;
    const missing = [];

    for (const event of Object.values(calendar)) {
        if (event.type !== "VEVENT" || !event.start) continue;
        if (!isAssignmentEvent(event)) continue;

        const id = String(event.uid || "");
        if (!id || completed.has(id)) continue;

        const allDay = Boolean(event.start.dateOnly);
        const dueTimestamp = new Date(event.start).getTime();
        // An all-day assignment is not missing until that whole day is over.
        const deadline = allDay ? dueTimestamp + 86400000 : dueTimestamp;

        if (deadline >= now.getTime() || deadline < start) continue;

        missing.push({
            id,
            title: String(event.summary || "Untitled assignment")
                .replace(/^assignment\s*:\s*/i, ""),
            url: getCanvasURL(event),
            due: dueTimestamp,
            allDay
        });
    }

    return missing.sort((a, b) => a.due - b.due);
}

export async function getMissingAssignments(feedURL, options = {}) {
    const calendar = await fetchMissingAssignmentsCalendar(feedURL);
    return findMissingAssignments(calendar, options);
}

// --- Weekly summary ---

/**
 * Bucket the user's Canvas assignments for a weekly reflection:
 * - completed: flagged done by the user during the past `weekDays` days
 *   (flag times come from the /missing mark-done menu),
 * - missing: due in the past week but never flagged done,
 * - upcoming: due within the next `weekDays` days and not flagged done.
 */
export function findWeeklySummary(
    calendar,
    { now = new Date(), completedTimes = {}, weekDays = 7 } = {}
) {
    if (!Number.isInteger(weekDays) || weekDays < 1) {
        throw new Error("weekDays must be a positive integer");
    }

    const weekMs = weekDays * 86400000;
    const weekStart = now.getTime() - weekMs;
    const weekEnd = now.getTime() + weekMs;
    const completedIds = new Set(Object.keys(completedTimes));

    const completed = [];
    const missing = [];
    const upcoming = [];

    for (const event of Object.values(calendar)) {
        if (event.type !== "VEVENT" || !event.start) continue;
        if (!isAssignmentEvent(event)) continue;

        const id = String(event.uid || "");
        if (!id) continue;

        const due = new Date(event.start).getTime();
        if (Number.isNaN(due)) continue;

        const summary = String(event.summary || "");
        const allDay = Boolean(event.start.dateOnly);
        const item = {
            id,
            title: stripCourseName(summary.replace(/^assignment\s*:\s*/i, ""))
                || "Untitled assignment",
            courseName: getCourseName(summary),
            url: getCanvasURL(event),
            due,
            allDay
        };

        if (completedIds.has(id)) {
            const flaggedAt = completedTimes[id];
            if (flaggedAt >= weekStart && flaggedAt <= now.getTime()) {
                completed.push(item);
            }
            continue;
        }

        // An all-day assignment is not missing until that whole day is over.
        const deadline = allDay ? due + 86400000 : due;

        if (deadline < now.getTime() && deadline >= weekStart) {
            missing.push(item);
        } else if (deadline >= now.getTime() && due <= weekEnd) {
            upcoming.push(item);
        }
    }

    const byDue = (a, b) => a.due - b.due;

    return {
        completed: completed.sort(byDue),
        missing: missing.sort(byDue),
        upcoming: upcoming.sort(byDue)
    };
}

export async function getWeeklySummary(feedURL, options = {}) {
    const calendar = await fetchMissingAssignmentsCalendar(feedURL);
    return findWeeklySummary(calendar, options);
}


/**
 * Return a calendar date using the bot's
 * local timezone, in YYYY-MM-DD format.
 */
function getLocalDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

/**
 * All-day calendar events have date-only values.
 * Preserve their calendar date without converting
 * it to the bot's local timezone.
 */
function getUTCDateKey(date) {
  return date.toISOString().slice(0, 10);
}

/**
 * Find assignments due exactly 1 or 3
 * calendar days from today.
 */
export function findDueReminders(
  calendar,
  { now = new Date(), completedIds = [] } = {}
) {
  const completed = new Set(completedIds);

  // Calculate target dates using local calendar days.
  const targetDates = new Map();

  for (const days of [1, 2, 3]) {
    const target = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + days
    );

    targetDates.set(getLocalDateKey(target), days);
  }

  const reminders = [];

  for (const event of Object.values(calendar)) {
    if (event.type !== "VEVENT" || !event.start) {
      continue;
    }

    
    if (!isAssignmentEvent(event)) {
    continue;
}


    const id = String(event.uid || "");

    if (!id || completed.has(id)) {
      continue;
    }

    const dueDate = new Date(event.start);

    if (Number.isNaN(dueDate.getTime())) {
      continue;
    }

    const allDay = Boolean(
      event.isFullDay || event.start.dateOnly
    );

    const dateKey = allDay
      ? getUTCDateKey(dueDate)
      : getLocalDateKey(dueDate);

    const daysBefore = targetDates.get(dateKey);

    // Ignore anything not due in 1 or 3 days.
    if (daysBefore === undefined) {
      continue;
    }

    reminders.push({
      id,
      title: String(
        event.summary || "Untitled assignment"
      ).replace(/^assignment\s*:\s*/i, ""),
      url: getCanvasURL(event),
      due: dueDate.getTime(),
      allDay,
      daysBefore
    });
  }

  return reminders.sort((a, b) => a.due - b.due);
}

/**
 * Download the student's Canvas calendar
 * and return their qualifying assignments.
 */
export async function getDueReminders(
  feedURL,
  options = {}
) {
  const calendar =
    await fetchMissingAssignmentsCalendar(feedURL);

  return findDueReminders(calendar, options);
}