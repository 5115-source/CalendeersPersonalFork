import { expect } from "chai";
import axios from "axios";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MessageFlags } from "discord.js";
import event from "../src/events/interactionCreate.js";
import { getDailyPlan, saveCalendar } from "../src/services/calendarStore.js";

const feed = "https://canvas.uw.edu/feeds/calendars/user_test.ics";

function command(userId, subcommand, time = "23:59") {
  const result = {
    user: { id: userId }, commandName: "daily-plan",
    options: { getSubcommand: () => subcommand, getString: () => time },
    isChatInputCommand: () => true,
    deferReply: async value => { result.deferred = value; },
    editReply: async value => { result.response = value; }
  };
  return result;
}

function component(userId, customId, values = []) {
  const result = {
    user: { id: userId }, customId, values,
    isChatInputCommand: () => false,
    isStringSelectMenu: () => customId.startsWith("daily_select:"),
    isButton: () => !customId.startsWith("daily_select:"),
    reply: async value => { result.replyValue = value; },
    update: async value => { result.response = value; }
  };
  return result;
}

function calendar(count) {
  const due = new Date(Date.now() + 2 * 86400000).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  return ["BEGIN:VCALENDAR", "VERSION:2.0",
    ...Array.from({ length: count }, (_, i) =>
      ["BEGIN:VEVENT", `UID:event-assignment-${i}`, `SUMMARY:Assignment: Work ${i} [CSS 1]`, `DTSTART:${due}`, "END:VEVENT"].join("\r\n")),
    "END:VCALENDAR"].join("\r\n");
}

describe("Daily plan Discord interactions", () => {
  let dir;
  let oldDir;
  let oldKey;
  let oldGet;
  let RealDate;
  beforeEach(() => {
    RealDate = global.Date;
    const fixed = RealDate.parse("2026-07-01T20:00:00Z");
    global.Date = class extends RealDate {
      constructor(...args) { super(...(args.length ? args : [fixed])); }
      static now() { return fixed; }
    };
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "calendeers-interaction-"));
    oldDir = process.env.CALENDAR_DATA_DIR;
    oldKey = process.env.CALENDAR_ENCRYPTION_KEY;
    oldGet = axios.get;
    process.env.CALENDAR_DATA_DIR = dir;
    process.env.CALENDAR_ENCRYPTION_KEY = "b".repeat(64);
  });
  afterEach(() => {
    global.Date = RealDate;
    axios.get = oldGet;
    fs.rmSync(dir, { recursive: true, force: true });
    if (oldDir === undefined) delete process.env.CALENDAR_DATA_DIR;
    else process.env.CALENDAR_DATA_DIR = oldDir;
    if (oldKey === undefined) delete process.env.CALENDAR_ENCRYPTION_KEY;
    else process.env.CALENDAR_ENCRYPTION_KEY = oldKey;
  });

  it("handles missing calendar, invalid time, empty feed and feed failures privately", async () => {
    let request = command("one", "set", "bad");
    await event.execute(request);
    expect(request.deferred.flags).to.equal(MessageFlags.Ephemeral);
    expect(request.response).to.include("HH:MM");
    request = command("one", "set");
    await event.execute(request);
    expect(request.response).to.include("/connect");
    saveCalendar("one", feed);
    axios.get = async () => ({ data: calendar(0) });
    request = command("one", "set");
    await event.execute(request);
    expect(request.response).to.include("No upcoming assignments");
    axios.get = async () => { throw new Error("offline"); };
    request = command("one", "set");
    await event.execute(request);
    expect(request.response).to.include("Unable to connect to Canvas");
  });

  it("explains when a reminder time has already passed in Pacific time", async () => {
    const request = command("one", "set", "12:45");
    await event.execute(request);
    expect(request.deferred.flags).to.equal(MessageFlags.Ephemeral);
    expect(request.response).to.include("Pacific time today");
    expect(request.response).to.include("already passed");
  });

  it("selects across pages, protects user data, replaces and clears a plan", async () => {
    saveCalendar("one", feed);
    axios.get = async () => ({ data: calendar(26) });
    const request = command("one", "set");
    await event.execute(request);
    let menu = request.response.components[0].toJSON().components[0];
    expect(menu.options).to.have.length(25);
    expect(menu.options[0].description).to.include("CSS 1");
    const token = menu.custom_id.split(":")[1];
    let interaction = component("other", menu.custom_id, ["0"]);
    await event.execute(interaction);
    expect(interaction.replyValue.flags).to.equal(MessageFlags.Ephemeral);
    expect(interaction.replyValue.content).to.include("expired");
    interaction = component("one", menu.custom_id, ["0"]);
    await event.execute(interaction);
    interaction = component("one", `daily_next:${token}`);
    await event.execute(interaction);
    menu = interaction.response.components[0].toJSON().components[0];
    expect(menu.options).to.have.length(1);
    interaction = component("one", menu.custom_id, ["25"]);
    await event.execute(interaction);
    interaction = component("one", `daily_save:${token}`);
    await event.execute(interaction);
    expect(interaction.response.content).to.include("saved");
    expect(getDailyPlan("one").assignments).to.have.length(2);
    expect(getDailyPlan("other")).to.equal(null);
    const view = command("one", "view");
    await event.execute(view);
    expect(view.response.content).to.include("Pending");
    const replacement = command("one", "set");
    await event.execute(replacement);
    const nextToken = replacement.response.components[0].toJSON().components[0].custom_id.split(":")[1];
    await event.execute(component("one", `daily_select:${nextToken}`, ["1"]));
    await event.execute(component("one", `daily_save:${nextToken}`));
    expect(getDailyPlan("one").assignments).to.have.length(1);
    const clear = command("one", "clear");
    await event.execute(clear);
    expect(clear.response).to.include("cleared");
    expect(getDailyPlan("one")).to.equal(null);
    const expired = component("one", `daily_save:${nextToken}`);
    await event.execute(expired);
    expect(expired.replyValue.content).to.include("expired");
    const empty = command("one", "view");
    await event.execute(empty);
    expect(empty.response).to.include("no daily plan");
  });

  it("removes a plan and invalidates selections on disconnect", async () => {
    saveCalendar("one", feed);
    axios.get = async () => ({ data: calendar(1) });
    const request = command("one", "set");
    await event.execute(request);
    const id = request.response.components[0].toJSON().components[0].custom_id;
    await event.execute(component("one", id, ["0"]));
    await event.execute(component("one", id.replace("daily_select", "daily_save")));
    const next = command("one", "set");
    await event.execute(next);
    const nextId = next.response.components[0].toJSON().components[0].custom_id;
    let response;
    await event.execute({
      user: { id: "one" }, commandName: "disconnect",
      isChatInputCommand: () => true,
      reply: async value => { response = value; }
    });
    expect(response.flags).to.equal(MessageFlags.Ephemeral);
    expect(getDailyPlan("one")).to.equal(null);
    const stale = component("one", nextId, ["0"]);
    await event.execute(stale);
    expect(stale.replyValue.content).to.include("expired");
  });

  it("enforces five selections across pages and reports corrupt plan storage", async () => {
    saveCalendar("one", feed);
    axios.get = async () => ({ data: calendar(26) });
    const request = command("one", "set");
    await event.execute(request);
    const id = request.response.components[0].toJSON().components[0].custom_id;
    const token = id.split(":")[1];
    await event.execute(component("one", id, ["0", "1", "2", "3", "4"]));
    await event.execute(component("one", `daily_next:${token}`));
    const overLimit = component("one", id, ["25"]);
    await event.execute(overLimit);
    expect(overLimit.replyValue.content).to.include("no more than five");
    expect(overLimit.replyValue.flags).to.equal(MessageFlags.Ephemeral);
    await event.execute(component("one", `daily_save:${token}`));
    expect(getDailyPlan("one").assignments).to.have.length(5);
    fs.writeFileSync(path.join(dir, "daily-plans.json"), "{bad json");
    const view = command("one", "view");
    await event.execute(view);
    expect(view.response).to.include("Unable to load or save");
  });
});
