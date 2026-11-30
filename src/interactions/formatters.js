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
