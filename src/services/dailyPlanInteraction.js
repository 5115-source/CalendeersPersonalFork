import { randomBytes } from "node:crypto";
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, StringSelectMenuBuilder
} from "discord.js";
import {
  getCalendar, getCompletedAssignments, removeDailyPlan, saveDailyPlan
} from "./calendarStore.js";
import { CanvasFeedError, getUpcomingEvents } from "./canvasFeed.js";
import {
  createDailyPlan, currentDailyPlan, formatDailyPlan, parseReminderTime
} from "./dailyPlan.js";

const sessions = new Map();
const PAGE_SIZE = 25;
const MENU_LIFETIME = 15 * 60 * 1000;

export function invalidateDailyPlanSelection(userId) {
  sessions.delete(userId);
}

function safe(value, length) {
  return String(value || "").replace(/[\r\n`*_~|<>@]/g, " ").slice(0, length);
}

function selectionMessage(session) {
  const start = session.page * PAGE_SIZE;
  const pageItems = session.assignments.slice(start, start + PAGE_SIZE);
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`daily_select:${session.token}`)
    .setPlaceholder("Choose assignments on this page")
    .setMinValues(0)
    .setMaxValues(Math.min(5, pageItems.length))
    .addOptions(pageItems.map((item, index) => {
      const due = item.allDay
        ? new Date(item.start).toLocaleDateString("en-US", { timeZone: "UTC", dateStyle: "medium" }) + " (all day)"
        : new Date(item.start).toLocaleString("en-US", {
          timeZone: "America/Los_Angeles", month: "short", day: "numeric",
          hour: "numeric", minute: "2-digit"
        }) + " PT";
      return {
        label: safe(item.title, 100) || "Untitled assignment",
        description: `${safe(item.courseName, 55) || "Course not specified"} · ${due}`.slice(0, 100),
        value: String(start + index),
        default: session.selected.has(start + index)
      };
    }));
  const pages = Math.ceil(session.assignments.length / PAGE_SIZE);
  const buttons = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`daily_prev:${session.token}`).setLabel("Previous")
      .setStyle(ButtonStyle.Secondary).setDisabled(session.page === 0),
    new ButtonBuilder().setCustomId(`daily_next:${session.token}`).setLabel("Next")
      .setStyle(ButtonStyle.Secondary).setDisabled(session.page + 1 >= pages),
    new ButtonBuilder().setCustomId(`daily_save:${session.token}`).setLabel("Save plan")
      .setStyle(ButtonStyle.Primary).setDisabled(session.selected.size === 0)
  );
  return {
    content: `Choose up to five assignments, then select **Save plan**. Page ${session.page + 1}/${pages}; selected ${session.selected.size}/5.`,
    components: [new ActionRowBuilder().addComponents(menu), buttons],
    allowedMentions: { parse: [] }
  };
}

const statusText = {
  pending: "Pending",
  sending: "Delivery attempted; status unknown after interruption",
  sent: "Sent",
  failed: "Delivery failed; enable DMs and set a new plan"
};

export async function handleDailyPlanCommand(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const userId = interaction.user.id;
  try {
    const subcommand = interaction.options.getSubcommand();
    if (subcommand === "clear") {
      invalidateDailyPlanSelection(userId);
      const removed = removeDailyPlan(userId);
      await interaction.editReply(removed ? "Your daily plan was cleared." : "You have no daily plan.");
      return;
    }
    if (subcommand === "view") {
      const plan = currentDailyPlan(userId);
      await interaction.editReply(plan ? {
        content: `**Your daily plan**\n${formatDailyPlan(plan)}\n\nReminder: <t:${Math.floor(plan.reminderAt / 1000)}:f> (${statusText[plan.status]}).`,
        allowedMentions: { parse: [] }
      } : "You have no daily plan.");
      return;
    }
    if (subcommand !== "set") throw new Error("Unknown daily plan subcommand");

    const reminderAt = parseReminderTime(interaction.options.getString("time"));
    const url = getCalendar(userId);
    if (!url) {
      await interaction.editReply("Please use `/connect` first.");
      return;
    }
    const session = {
      token: randomBytes(12).toString("hex"), reminderAt,
      expiresAt: Math.min(Date.now() + MENU_LIFETIME, reminderAt),
      page: 0, selected: new Set(), assignments: []
    };
    sessions.set(userId, session);
    const timer = setTimeout(() => {
      if (sessions.get(userId) === session) sessions.delete(userId);
    }, MENU_LIFETIME);
    timer.unref();
    session.assignments = await getUpcomingEvents(url, {
      numberOfDays: 30, assignmentsOnly: true,
      completedIds: getCompletedAssignments(userId)
    });
    if (sessions.get(userId) !== session) {
      await interaction.editReply("This selection has expired. Run `/daily-plan set` again.");
      return;
    }
    if (!session.assignments.length) {
      sessions.delete(userId);
      await interaction.editReply("No upcoming assignments found in the next 30 days.");
      return;
    }
    await interaction.editReply(selectionMessage(session));
  } catch (error) {
    console.error("Unable to handle daily planner command.");
    await interaction.editReply(error instanceof CanvasFeedError ||
      (error instanceof Error && error.message.startsWith("Enter a valid future Pacific"))
      ? error.message : "Unable to load or save your daily plan. Please try again.");
  }
}

export async function handleDailyPlanComponent(interaction) {
  const [action, token] = interaction.customId.split(":");
  const userId = interaction.user.id;
  const session = sessions.get(userId);
  if (!session || session.token !== token || Date.now() >= session.expiresAt) {
    if (session && session.token === token) sessions.delete(userId);
    await interaction.reply({
      content: "This selection has expired. Run `/daily-plan set` again.",
      flags: MessageFlags.Ephemeral
    });
    return;
  }
  try {
    if (action === "daily_select") {
      const start = session.page * PAGE_SIZE;
      const selected = new Set([...session.selected].filter(i => i < start || i >= start + PAGE_SIZE));
      for (const value of interaction.values) {
        if (!/^\d+$/.test(value)) throw new Error("Invalid selection");
        const index = Number(value);
        if (index < start || index >= Math.min(start + PAGE_SIZE, session.assignments.length)) {
          throw new Error("Invalid selection");
        }
        selected.add(index);
      }
      if (selected.size > 5) {
        await interaction.reply({ content: "Choose no more than five assignments across all pages.", flags: MessageFlags.Ephemeral });
        return;
      }
      session.selected = selected;
    } else if (action === "daily_prev") {
      session.page = Math.max(0, session.page - 1);
    } else if (action === "daily_next") {
      session.page = Math.min(Math.ceil(session.assignments.length / PAGE_SIZE) - 1, session.page + 1);
    } else if (action === "daily_save") {
      if (!getCalendar(userId)) throw new Error("Calendar disconnected");
      const assignments = [...session.selected].sort((a, b) => a - b).map(i => session.assignments[i]);
      const plan = createDailyPlan(assignments, session.reminderAt);
      saveDailyPlan(userId, plan);
      sessions.delete(userId);
      await interaction.update({
        content: `**Your daily plan was saved**\n${formatDailyPlan(plan)}\n\nReminder: <t:${Math.floor(plan.reminderAt / 1000)}:f>`,
        components: [], allowedMentions: { parse: [] }
      });
      return;
    } else {
      throw new Error("Invalid action");
    }
    await interaction.update(selectionMessage(session));
  } catch {
    console.error("Unable to save daily planner selection.");
    await interaction.reply({ content: "Unable to save that selection. Run `/daily-plan set` again.", flags: MessageFlags.Ephemeral });
  }
}
