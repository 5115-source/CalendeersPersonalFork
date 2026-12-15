import { expect } from "chai";
import fs from "node:fs";
import { MessageFlags } from "discord.js";
import readyEvent from "../src/events/ready.js";
import interactionEvent from "../src/events/interactionCreate.js";

describe("/help documentation", () => {
  it("covers every registered command in both the help response and README", async () => {
    let registered;
    const client = {
      user: { username: "Calendeers" },
      guilds: { cache: new Map([["test", {
        name: "Test Guild",
        commands: { set: async commands => { registered = commands; } }
      }]]) },
      users: { cache: new Map() }
    };

    const originalSetTimeout = globalThis.setTimeout;
    globalThis.setTimeout = () => 0;
    try {
      await readyEvent.execute(client);
    } finally {
      globalThis.setTimeout = originalSetTimeout;
    }

    const request = {
      commandName: "help",
      isChatInputCommand: () => true,
      reply: async response => { request.response = response; }
    };
    await interactionEvent.execute(request);

    const { content, flags } = request.response;
    const readme = fs.readFileSync(new URL("../README.md", import.meta.url), "utf8");
    expect(flags).to.equal(MessageFlags.Ephemeral);
    expect(content.length).to.be.at.most(2000);
    for (const { name } of registered) {
      expect(content, `help missing /${name}`).to.include(`/${name}`);
      expect(readme, `README missing /${name}`).to.include(`/${name}`);
    }
    expect(content).to.include("number-of-days:<1-30>");
    expect(content).to.include("course:<name>");
    expect(content).to.include("output-format:<due-date|by-class>");
    expect(content).to.include("soonest first");
    expect(content).to.include("Other / Unassigned");
    expect(content).to.include("days:<1-120>");
    expect(content).to.include("14 days by default");
    expect(content).to.include("mark submitted assignments as done");
    expect(content).to.include("due in 1 or 3 days");
    expect(readme).to.include("due in 1 or 3 days");
  });
});