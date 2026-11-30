// discord.js re-emits rejected async event listeners as the client's
// "error" event. Without a listener Node treats that as fatal and the
// whole bot exits, so log it and keep running instead.
export function registerErrorHandlers(client) {
  client.on("error", (error) => {
    console.error("Discord client error:", error);
  });
}
