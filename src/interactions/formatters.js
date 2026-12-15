import { ActionRowBuilder, StringSelectMenuBuilder } from "discord.js";

export function safeText(value, maxLength = 100) {
  return String(value || "")
    .replace(/[\r\n`*_~|<>]/g, " ")
    .slice(0, maxLength);
}

const MAX_MESSAGE_LENGTH = 1900;
const MAX_MENU_OPTIONS = 25;

export function formatEventDate(timestamp, allDay) {
  if (allDay) {
    return new Date(timestamp).toLocaleDateString("en-US", {
      timeZone: "UTC",
      month: "short",
      day: "numeric"
    }) + " (all day)";
  }

  return `<t:${Math.floor(timestamp / 1000)}:f>`;
}

export function formatUpcomingEvents(events, heading) {
  const lines = events.map(item =>
    `📚 **${safeText(item.title)}**\n` +
    (item.courseName ? `🎓 ${safeText(item.courseName, 60)}\n` : "") +
    `🕒 ${formatEventDate(item.start, item.allDay)}\n` +
    (item.location ? `📍 ${safeText(item.location, 60)}` : "")
  );

  return `🦌 **${heading}**\n\n` + lines.join("\n\n");
}

// Limit assignment replies to one Discord message while preserving the
// number of assignments omitted from the preview.
export function formatUpcomingAssignments(events, heading, outputFormat = "due-date") {
  if (outputFormat !== "due-date" && outputFormat !== "by-class") {
    throw new RangeError("Invalid output format");
  }

  const sorted = [...events].sort((a, b) => a.start - b.start);
  const sections = [];

  if (outputFormat === "due-date") {
    sections.push({ header: "", items: sorted });
  } else {
    const groups = new Map();
    for (const item of sorted) {
      const name = item.courseName?.trim() || "Other / Unassigned";
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(item);
    }
    const names = [...groups.keys()].sort((a, b) =>
      a === "Other / Unassigned" ? 1 :
        b === "Other / Unassigned" ? -1 : a.localeCompare(b)
    );
    for (const name of names) {
      sections.push({ header: `🎓 **${safeText(name, 60)}**`, items: groups.get(name) });
    }
  }

  let content = `🦌 **${heading}**\n\n`;
  let shown = 0;

  for (const { header, items } of sections) {
    for (const item of items) {
      const block = `📚 **${safeText(item.title)}**\n` +
        (outputFormat === "due-date" && item.courseName
          ? `🎓 ${safeText(item.courseName, 60)}\n` : "") +
        `🕒 ${formatEventDate(item.start, item.allDay)}` +
        (item.location ? `\n📍 ${safeText(item.location, 60)}` : "");
      const prefix = (header && item === items[0] ? header + "\n" : "") +
        (shown ? "\n\n" : "");
      const omitted = events.length - shown;
      const more = omitted > 1 ? `\n\n…and ${omitted} more` : "";

      if (content.length + prefix.length + block.length + more.length > MAX_MESSAGE_LENGTH) {
        return content.trimEnd() + `\n\n…and ${omitted} more`;
      }

      content += prefix + block;
      shown += 1;
    }
  }

  return content.trimEnd();
}

export function formatMissingAssignments(assignments, lookbackDays, now = Date.now()) {
  let content =
    `⚠️ **You have ${assignments.length} missing ` +
    `${assignments.length === 1 ? "assignment" : "assignments"} ` +
    `(past ${lookbackDays} days)**\n\n`;
  const footer =
    "\n\nSubmit them on Canvas (late if allowed) or reach out to your " +
    "professor. Already turned one in? Pick it below to mark it done.";

  let shown = 0;

  for (const item of assignments) {
    const daysLate = Math.max(1, Math.floor((now - item.due) / 86400000));
    const due = formatEventDate(item.due, item.allDay);
    const block =
      `📕 **${safeText(item.title)}**\n` +
      `🕒 Due ${due} · ${daysLate} ${daysLate === 1 ? "day" : "days"} late` +
      (item.url ? `\n🔗 <${item.url}>` : "") +
      "\n\n";

    const remaining = assignments.length - shown - 1;
    const moreNote = remaining > 0 ? `…and ${remaining} more` : "";

    if (content.length + block.length + footer.length + moreNote.length > MAX_MESSAGE_LENGTH) {
      break;
    }

    content += block;
    shown += 1;
  }

  if (shown < assignments.length) {
    content += `…and ${assignments.length - shown} more`;
  }

  return content.trimEnd() + footer;
}

export function buildMarkDoneMenu(assignments) {
  const menu = new StringSelectMenuBuilder()
    .setCustomId("missing_mark_done")
    .setPlaceholder("Mark assignments as done")
    .setMinValues(1);

  const options = assignments.slice(0, MAX_MENU_OPTIONS).map(item => ({
    label: safeText(item.title) || "Untitled assignment",
    value: item.id.slice(0, 100)
  }));

  menu.addOptions(options).setMaxValues(options.length);

  return new ActionRowBuilder().addComponents(menu);
}

const MAX_SUMMARY_ITEMS = 5;

function formatSummaryLines(items) {
  const lines = items.slice(0, MAX_SUMMARY_ITEMS).map(item =>
    `• **${safeText(item.title, 45)}**` +
    (item.courseName ? ` (${safeText(item.courseName, 25)})` : "") +
    ` — ${formatEventDate(item.due, item.allDay)}`
  );

  if (items.length > MAX_SUMMARY_ITEMS) {
    lines.push(`…and ${items.length - MAX_SUMMARY_ITEMS} more`);
  }

  return lines.join("\n");
}

export function formatWeeklySummary({ completed, missing, upcoming }) {
  const sections = [
    "🦌 **Your Weekly Summary**",
    "",
    "**📘 Past week**",
    `✅ Marked done this week: ${completed.length}` +
      (completed.length ? `\n${formatSummaryLines(completed)}` : ""),
    "",
    missing.length
      ? `⚠️ Due last week but not marked done: ${missing.length}\n` +
        formatSummaryLines(missing) +
        "\nAlready turned one in? Run `/missing` to mark it done."
      : "⚠️ Nothing from last week is still unsubmitted. Nice work!",
    "",
    "**📅 Upcoming week**",
    upcoming.length
      ? `${upcoming.length} ${upcoming.length === 1 ? "assignment" : "assignments"} due ` +
        `in the next 7 days:\n${formatSummaryLines(upcoming)}`
      : "No assignments due in the next 7 days."
  ];

  return sections.join("\n");
}