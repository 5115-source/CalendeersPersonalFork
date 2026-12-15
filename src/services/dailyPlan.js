import { randomUUID } from "node:crypto";
import {
  getDailyPlan,
  getDailyPlanUserIds,
  removeDailyPlan,
  saveDailyPlan
} from "./calendarStore.js";

const zone = "America/Los_Angeles";
const dateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit"
});
const timeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23"
});

export function pacificDate(now = new Date()) {
  const parts = Object.fromEntries(dateFormatter.formatToParts(now).map(p => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function parseReminderTime(value, now = new Date()) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value || "")) {
    throw new Error("Enter a valid future Pacific time in HH:MM format.");
  }
  const day = pacificDate(now);
  const utc = Date.parse(`${day}T${value}:00Z`);
  // Both offsets must be checked on the days when Pacific daylight time changes.
  const matches = [7, 8].map(hours => utc + hours * 3600000)
    .filter(timestamp => pacificDate(new Date(timestamp)) === day &&
      timeFormatter.format(new Date(timestamp)) === value);
  if (!matches.length) {
    throw new Error("Enter a valid future Pacific time today in HH:MM format.");
  }
  const futureMatches = matches.filter(timestamp => timestamp > now.getTime());
  if (!futureMatches.length) {
    throw new Error("Enter a valid future Pacific time today in HH:MM format. That time has already passed.");
  }
  return Math.min(...futureMatches);
}

export function createDailyPlan(assignments, reminderAt, now = new Date()) {
  if (!Array.isArray(assignments) || assignments.length < 1 || assignments.length > 5 ||
      !Number.isFinite(reminderAt) || reminderAt <= now.getTime() ||
      pacificDate(new Date(reminderAt)) !== pacificDate(now)) {
    throw new Error("Invalid daily plan.");
  }
  return {
    id: randomUUID(),
    day: pacificDate(now),
    reminderAt,
    status: "pending",
    assignments: assignments.map(({ id, title, courseName, start, allDay }) =>
      ({ id, title, courseName, start, allDay }))
  };
}

export function currentDailyPlan(userId, now = new Date()) {
  const plan = getDailyPlan(userId);
  if (!plan) return null;
  if (typeof plan.day !== "string" || !Array.isArray(plan.assignments) ||
      !Number.isFinite(plan.reminderAt) || typeof plan.id !== "string" ||
      !["pending", "sending", "sent", "failed"].includes(plan.status)) {
    throw new Error("Invalid saved daily plan");
  }
  if (plan.day < pacificDate(now)) {
    removeDailyPlan(userId);
    return null;
  }
  return plan;
}

function clean(value, max) {
  return String(value || "").replace(/[\r\n`*_~|<>@]/g, " ").slice(0, max);
}

export function formatDailyPlan(plan) {
  const assignments = plan.assignments.map(item => {
    const due = item.allDay
      ? new Date(item.start).toLocaleDateString("en-US", { timeZone: "UTC", dateStyle: "medium" }) + " (all day)"
      : `<t:${Math.floor(item.start / 1000)}:f>`;
    return `• **${clean(item.title, 100)}** — ${clean(item.courseName, 60) || "Course not specified"} — ${due}`;
  });
  return assignments.join("\n");
}

let running = false;

export async function sendDailyPlanReminders(client, now = new Date()) {
  if (running) return;
  running = true;
  try {
    for (const userId of getDailyPlanUserIds()) {
      try {
        const plan = currentDailyPlan(userId, now);
        if (!plan || plan.status !== "pending" || plan.reminderAt > now.getTime()) continue;

        // Claim before contacting Discord: a crash can miss a DM, but cannot duplicate it.
        plan.status = "sending";
        saveDailyPlan(userId, plan);
        try {
          const user = await client.users.fetch(userId);
          const current = currentDailyPlan(userId);
          if (!current || current.id !== plan.id || current.status !== "sending") continue;
          await user.send({
            content: `🔔 **Your daily assignment plan**\n\n${formatDailyPlan(plan)}`,
            allowedMentions: { parse: [] }
          });
          plan.status = "sent";
        } catch {
          plan.status = "failed";
          console.error("Unable to deliver a daily plan reminder; DMs may be disabled.");
        }
        const current = currentDailyPlan(userId, new Date());
        if (current && current.id === plan.id && current.status === "sending") {
          saveDailyPlan(userId, plan);
        }
      } catch {
        console.error("Unable to process a saved daily plan.");
      }
    }
  } finally {
    running = false;
  }
}
