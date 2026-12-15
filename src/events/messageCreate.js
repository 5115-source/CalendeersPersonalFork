import { helpText } from "../interactions/commands.js";

const event = {
  name: "messageCreate",

  async execute(message) {
    // Ignore messages from bots
    if (message.author.bot) return;

    // Only respond to the help command
    if (message.content.toLowerCase() !== "!help") return;

    await message.reply(helpText);
  },
};

export default event;