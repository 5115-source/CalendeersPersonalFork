import {
  handlePing, handleConnect, handleDisconnect, handleSchedule,
  handleUpcomingAssignments, handleMissing, handleClasses
} from "../interactions/commands.js";
import { handleMarkDone, handleConnectSubmit } from "../interactions/components.js";

export {
  formatEventDate, formatUpcomingEvents, formatMissingAssignments
} from "../interactions/formatters.js";

const commands = new Map([
  ["ping", handlePing],
  ["connect", handleConnect],
  ["disconnect", handleDisconnect],
  ["schedule", handleSchedule],
  ["upcoming-assignments", handleUpcomingAssignments],
  ["missing", handleMissing],
  ["classes", handleClasses]
]);

const event = {
  name: "interactionCreate",

  async execute(interaction) {
    if (interaction.isChatInputCommand()) {
      const handler = commands.get(interaction.commandName);
      if (handler) {
        await handler(interaction);
        return;
      }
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
  }
};

export default event;
