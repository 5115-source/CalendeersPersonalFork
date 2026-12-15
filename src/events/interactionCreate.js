import {
  handleHelp, handlePing, handleConnect, handleDisconnect, handleSchedule,
  handleUpcomingAssignments, handleMissing, handleWeeklySummary, handleClasses,
  handleStatus, handlePrivacy
} from "../interactions/commands.js";
import { handleMarkDone, handleConnectSubmit } from "../interactions/components.js";
import { handleDailyPlanCommand, handleDailyPlanComponent } from "../services/dailyPlanInteraction.js";
import { MessageFlags } from "discord.js";

export {
  formatEventDate, formatUpcomingEvents, formatMissingAssignments
} from "../interactions/formatters.js";

const commands = new Map([
  ["help", handleHelp],
  ["ping", handlePing],
  ["connect", handleConnect],
  ["disconnect", handleDisconnect],
  ["schedule", handleSchedule],
  ["upcoming-assignments", handleUpcomingAssignments],
  ["missing", handleMissing],
  ["weekly-summary", handleWeeklySummary],
  ["daily-plan", handleDailyPlanCommand],
  ["classes", handleClasses],
  ["status", handleStatus],
  ["privacy", handlePrivacy]
]);

const event = {
  name: "interactionCreate",

  async execute(interaction) {
    try {
      if (interaction.isChatInputCommand()) {
        const handler = commands.get(interaction.commandName);
        if (handler) {
          await handler(interaction);
          return;
        }
      }

      if ((interaction.isStringSelectMenu() || interaction.isButton?.()) &&
          /^daily_(?:select|prev|next|save):/.test(interaction.customId)) {
        await handleDailyPlanComponent(interaction);
        return;
      }

      if (
        interaction.isStringSelectMenu() &&
        interaction.customId === "missing_mark_done"
      ) {
        await handleMarkDone(interaction);
        return;
      }

      if (
        interaction.isModalSubmit() &&
        interaction.customId === "connect_calendar"
      ) {
        await handleConnectSubmit(interaction);
      }
    } catch (error) {
      console.error("Interaction handler failed:", error);
      await sendErrorReply(interaction);
    }
  }
};

const ERROR_MESSAGE =
  "Something went wrong while running that command. Please try again.";

async function sendErrorReply(interaction) {
  try {
    if (interaction.deferred && !interaction.replied) {
      await interaction.editReply({ content: ERROR_MESSAGE });
    } else if (interaction.replied) {
      await interaction.followUp({
        content: ERROR_MESSAGE,
        flags: MessageFlags.Ephemeral
      });
    } else {
      await interaction.reply({
        content: ERROR_MESSAGE,
        flags: MessageFlags.Ephemeral
      });
    }
  } catch (error) {
    console.error("Failed to send error reply:", error);
  }
}

export default event;
