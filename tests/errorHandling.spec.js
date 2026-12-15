import { expect } from "chai";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MessageFlags } from "discord.js";
import interactionEvent from "../src/events/interactionCreate.js";
import memberAddEvent from "../src/events/guildMemberAdd.js";
import { registerErrorHandlers } from "../src/helpers/errorHandling.js";

const ERROR_MESSAGE =
  "Something went wrong while running that command. Please try again.";
const WELCOME_CHANNEL = process.env.CHANNEL_NAME;

function interaction(name, overrides = {}) {
  const result = {
    user: { id: "user-one" },
    commandName: name,
    customId: name,
    replies: [],
    edits: [],
    followUps: [],
    options: {
      getInteger: () => null,
      getString: () => null
    },
    isChatInputCommand: () => true,
    isStringSelectMenu: () => false,
    isModalSubmit: () => false,
    reply: async value => { result.replies.push(value); result.replied = true; },
    deferReply: async value => { result.deferredWith = value; result.deferred = true; },
    editReply: async value => { result.edits.push(value); },
    followUp: async value => { result.followUps.push(value); },
    ...overrides
  };
  return result;
}

function member(channels) {
  return {
    id: "new-member",
    guild: { channels: { cache: channels } }
  };
}

describe("error handling keeps the bot running", () => {
  let directory;
  let previousDirectory;
  let previousKey;
  let originalError;
  let logged;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), "calendeers-errors-"));
    previousDirectory = process.env.CALENDAR_DATA_DIR;
    previousKey = process.env.CALENDAR_ENCRYPTION_KEY;
    process.env.CALENDAR_DATA_DIR = directory;
    process.env.CALENDAR_ENCRYPTION_KEY = "a".repeat(64);
    originalError = console.error;
    logged = [];
    console.error = (...args) => { logged.push(args); };
  });

  afterEach(() => {
    console.error = originalError;
    if (previousDirectory === undefined) delete process.env.CALENDAR_DATA_DIR;
    else process.env.CALENDAR_DATA_DIR = previousDirectory;
    if (previousKey === undefined) delete process.env.CALENDAR_ENCRYPTION_KEY;
    else process.env.CALENDAR_ENCRYPTION_KEY = previousKey;
    fs.rmSync(directory, { recursive: true, force: true });
  });

  function corruptCalendarFile() {
    fs.writeFileSync(path.join(directory, "calendar-links.json"), "{not json");
  }

  describe("guildMemberAdd", () => {
    it("skips the welcome message when the server has no welcome channel", async () => {
      const sent = [];
      const other = { name: "not-the-welcome-channel", send: async m => sent.push(m) };

      await memberAddEvent.execute(member([other]));

      expect(sent).to.deep.equal([]);
    });

    it("logs instead of throwing when sending the welcome message fails", async () => {
      const channel = {
        name: WELCOME_CHANNEL,
        send: async () => { throw new Error("Missing Permissions"); }
      };

      await memberAddEvent.execute(member([channel]));

      expect(logged).to.have.length(1);
      expect(logged[0][1].message).to.equal("Missing Permissions");
    });

    it("still sends the welcome message to the welcome channel", async () => {
      const sent = [];
      const channel = { name: WELCOME_CHANNEL, send: async m => sent.push(m) };

      await memberAddEvent.execute(member([channel]));

      expect(sent).to.have.length(1);
      expect(sent[0].content).to.include("<@new-member>");
    });
  });

  describe("interactionCreate", () => {
    it("replies with an ephemeral error when /disconnect hits a corrupted data file", async () => {
      corruptCalendarFile();
      const request = interaction("disconnect");

      await interactionEvent.execute(request);

      expect(request.replies).to.deep.equal([
        { content: ERROR_MESSAGE, flags: MessageFlags.Ephemeral }
      ]);
      expect(logged[0][1]).to.be.instanceOf(SyntaxError);
    });

    it("edits the deferred reply when a handler fails after deferReply", async () => {
      corruptCalendarFile();
      let edits = 0;
      const request = interaction("schedule", {
        // The handler's own error edit fails, so the error escapes it.
        editReply: async value => {
          edits += 1;
          if (edits === 1) throw new Error("Unknown Message");
          request.edits.push(value);
        }
      });

      await interactionEvent.execute(request);

      expect(request.deferredWith).to.deep.equal({ flags: MessageFlags.Ephemeral });
      expect(request.edits).to.deep.equal([{ content: ERROR_MESSAGE }]);
      expect(request.replies).to.deep.equal([]);
    });

    it("uses followUp when the interaction was already replied to", async () => {
      const request = interaction("ping", {
        reply: async () => {
          request.replied = true;
          throw new Error("reply failed after sending");
        }
      });

      await interactionEvent.execute(request);

      expect(request.followUps).to.deep.equal([
        { content: ERROR_MESSAGE, flags: MessageFlags.Ephemeral }
      ]);
    });

    it("does not reject when the error reply itself fails", async () => {
      corruptCalendarFile();
      const request = interaction("disconnect", {
        reply: async () => { throw new Error("Unknown interaction"); }
      });

      await interactionEvent.execute(request);

      expect(logged.map(args => args[0])).to.deep.equal([
        "Interaction handler failed:",
        "Failed to send error reply:"
      ]);
    });

    it("still answers /ping normally", async () => {
      const request = interaction("ping");

      await interactionEvent.execute(request);

      expect(request.replies).to.deep.equal(["Heya! Calendeers is online!"]);
      expect(logged).to.deep.equal([]);
    });
  });

  describe("registerErrorHandlers", () => {
    it("adds exactly one error listener to the client", () => {
      const client = new EventEmitter({ captureRejections: true });
      expect(client.listenerCount("error")).to.equal(0);

      registerErrorHandlers(client);

      expect(client.listenerCount("error")).to.equal(1);
    });

    it("logs rejected async listeners instead of crashing", async () => {
      const client = new EventEmitter({ captureRejections: true });
      registerErrorHandlers(client);
      const failure = new Error("listener failed");
      client.on("guildMemberAdd", async () => { throw failure; });

      // captureRejections routes the rejection to "error" on a later tick.
      const reported = new Promise(resolve => {
        console.error = (...args) => resolve(args);
      });
      client.emit("guildMemberAdd");

      const [prefix, error] = await reported;
      expect(prefix).to.equal("Discord client error:");
      expect(error).to.equal(failure);
    });
  });
});
