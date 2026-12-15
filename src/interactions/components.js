import { MessageFlags } from "discord.js";
import {
  saveCalendar, saveSchedule, markAssignmentsCompleted
} from "../services/calendarStore.js";
import { validateFeedURL, getUpcomingEvents, CanvasFeedError } from "../services/canvasFeed.js";
import { ScheduleError, downloadScheduleFile, parseClassSchedule } from "../services/classSchedule.js";

export async function handleMarkDone(interaction) {
  try {
    markAssignmentsCompleted(interaction.user.id, interaction.values);

    await interaction.update({
      content:
        `✅ Marked ${interaction.values.length} ` +
        `${interaction.values.length === 1 ? "assignment" : "assignments"} ` +
        "as done. Run `/missing` again to see what's left.",
      components: []
    });
  } catch (error) {
    console.error("Failed to mark assignments done:", error);
    await interaction.reply({
      content: "Unable to save that. Please try again.",
      flags: MessageFlags.Ephemeral
    });
  }
}

export async function handleConnectSubmit(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const input =
      interaction.fields.getTextInputValue("calendar_url");
    const file =
      interaction.fields.getUploadedFiles("schedule_file")?.first();

    if (!file) {
      throw new ScheduleError("Please upload your Register.UW .ics file.");
    }

    const url = validateFeedURL(input);

    await getUpcomingEvents(url);
    const schedule = parseClassSchedule(
      await downloadScheduleFile(file)
    );

    saveCalendar(interaction.user.id, url);
    saveSchedule(interaction.user.id, schedule);

    await interaction.editReply(
      "✅ Your calendars are connected!\n" +
      `Found ${schedule.courses.length} ` +
      `${schedule.courses.length === 1 ? "class" : "classes"}. ` +
      "Use `/classes` to see your classes and `/schedule` " +
      "for upcoming Canvas events."
    );

  } catch (error) {
    console.error("Failed to connect calendar:", error);
    await interaction.editReply(
      error instanceof ScheduleError || error instanceof CanvasFeedError
        ? `❌ ${error.message}`
        : "❌ Could not connect your calendars. " +
          "Make sure you're using a valid UW Canvas Calendar Feed URL " +
          "and a Register.UW .ics file."
    );
  }
}
