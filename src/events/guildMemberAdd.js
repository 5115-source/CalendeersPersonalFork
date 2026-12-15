import { userMention } from "discord.js";

const CHANNEL_NAME = process.env.CHANNEL_NAME;

const event = {
  name: "guildMemberAdd",
  async execute(member) {
    const channel = member.guild.channels.cache.find(
      (channel) => channel.name === CHANNEL_NAME
    );

    // Servers without a welcome channel are allowed; skip the message.
    if (!channel) return;

    /*
      TODO: Change getWelcomeMessage to getWelcomeMessageWithMeme to send a meme to welcome your user.
    */
    const welcomeMessage = await getWelcomeMessage(member.id);
    // A failed send (e.g. missing permissions) should not crash the bot.
    try {
      await channel.send(welcomeMessage);
    } catch (error) {
      console.error("Failed to send welcome message:", error);
    }
  },
};

const getWelcomeMessage = (userId) => {
  /*
    this function returns a welcome message.
    Play around with the code here and customise the welcome message.
  */
  return {
    content: `Welcome ${userMention(userId)},
    Hope you have great time here!
  `,
  };
};

export default event;
