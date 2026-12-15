import { expect } from "chai";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import {
  getDailyPlan, removeDailyPlan, saveDailyPlan
} from "../src/services/calendarStore.js";
import {
  createDailyPlan, currentDailyPlan, pacificDate, parseReminderTime, sendDailyPlanReminders
} from "../src/services/dailyPlan.js";

const key = "a".repeat(64);
const assignment = { id: "a", title: "Synthetic work", courseName: "CSS 1", start: Date.now() + 86400000, allDay: false };

describe("Daily plan storage and reminders", () => {
  let dir;
  let previousDir;
  let previousKey;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "calendeers-planner-"));
    previousDir = process.env.CALENDAR_DATA_DIR;
    previousKey = process.env.CALENDAR_ENCRYPTION_KEY;
    process.env.CALENDAR_DATA_DIR = dir;
    process.env.CALENDAR_ENCRYPTION_KEY = key;
  });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
    if (previousDir === undefined) delete process.env.CALENDAR_DATA_DIR;
    else process.env.CALENDAR_DATA_DIR = previousDir;
    if (previousKey === undefined) delete process.env.CALENDAR_ENCRYPTION_KEY;
    else process.env.CALENDAR_ENCRYPTION_KEY = previousKey;
  });

  it("creates, encrypts, replaces, isolates and removes plans across processes", () => {
    const now = new Date();
    const plan = createDailyPlan([assignment], now.getTime() + 1000, now);
    saveDailyPlan("one", plan);
    saveDailyPlan("two", { ...plan, id: "other" });
    expect(fs.readFileSync(path.join(dir, "daily-plans.json"), "utf8")).not.to.include("Synthetic work");
    const result = execFileSync(process.execPath, ["--input-type=module", "-e",
      "import { getDailyPlan } from './src/services/calendarStore.js'; process.stdout.write(JSON.stringify(getDailyPlan('one')))"],
    { cwd: process.cwd(), env: { ...process.env, CALENDAR_DATA_DIR: dir, CALENDAR_ENCRYPTION_KEY: key } });
    expect(JSON.parse(result.toString())).to.deep.equal(plan);
    saveDailyPlan("one", { ...plan, id: "replacement" });
    expect(getDailyPlan("one").id).to.equal("replacement");
    expect(getDailyPlan("two").id).to.equal("other");
    expect(removeDailyPlan("one")).to.equal(true);
    expect(getDailyPlan("one")).to.equal(null);
    expect(getDailyPlan("two").id).to.equal("other");
  });

  it("expires plans at Pacific midnight and reports corrupt records", () => {
    const now = new Date("2026-03-08T07:59:00Z");
    const plan = createDailyPlan([assignment], now.getTime() + 10000, now);
    saveDailyPlan("one", plan);
    expect(currentDailyPlan("one", now)).to.deep.equal(plan);
    expect(currentDailyPlan("one", new Date("2026-03-08T08:00:00Z"))).to.equal(null);
    expect(getDailyPlan("one")).to.equal(null);
    fs.writeFileSync(path.join(dir, "daily-plans.json"), '{"one":{"value":"broken"}}');
    expect(() => currentDailyPlan("one")).to.throw("Unable to read");
  });

  it("sends once even across repeated checks and preserves a failed DM status", async () => {
    const now = new Date();
    const plan = createDailyPlan([assignment], now.getTime() + 1, now);
    saveDailyPlan("one", plan);
    saveDailyPlan("two", { ...plan, id: "second" });
    const messages = [];
    const client = { users: { fetch: async id => ({
      send: async message => {
        if (id === "two") throw new Error("DM disabled");
        messages.push(message);
      }
    }) } };
    const due = new Date(now.getTime() + 1000);
    await sendDailyPlanReminders(client, due);
    await sendDailyPlanReminders(client, due);
    expect(messages).to.have.length(1);
    expect(messages[0].content).to.include("Synthetic work");
    expect(messages[0].allowedMentions.parse).to.deep.equal([]);
    expect(getDailyPlan("one").status).to.equal("sent");
    expect(getDailyPlan("two").status).to.equal("failed");
  });

  it("does not retry a persisted in-flight claim after restart", async () => {
    const now = new Date();
    const plan = createDailyPlan([assignment], now.getTime() + 1, now);
    saveDailyPlan("one", { ...plan, status: "sending" });
    let attempts = 0;
    await sendDailyPlanReminders({ users: { fetch: async () => { attempts++; } } }, new Date(now.getTime() + 1000));
    expect(attempts).to.equal(0);
  });

  it("delivers an overdue plan after a restart without duplicating it on the next restart", () => {
    const now = new Date();
    saveDailyPlan("one", createDailyPlan([assignment], now.getTime() + 1, now));
    const script = `
      import { sendDailyPlanReminders } from './src/services/dailyPlan.js';
      await sendDailyPlanReminders({ users: { fetch: async () => ({
        send: async () => process.stdout.write('sent')
      }) } });
    `;
    const options = { cwd: process.cwd(), env: { ...process.env, CALENDAR_DATA_DIR: dir, CALENDAR_ENCRYPTION_KEY: key } };
    expect(execFileSync(process.execPath, ["--input-type=module", "-e", script], options).toString()).to.equal("sent");
    expect(execFileSync(process.execPath, ["--input-type=module", "-e", script], options).toString()).to.equal("");
  });

  it("cancels a claimed reminder if the plan is cleared while fetching the user", async () => {
    const now = new Date();
    saveDailyPlan("one", createDailyPlan([assignment], now.getTime() + 1, now));
    let resolveUser;
    let sent = false;
    const client = { users: { fetch: () => new Promise(resolve => { resolveUser = resolve; }) } };
    const job = sendDailyPlanReminders(client, new Date(now.getTime() + 1000));
    removeDailyPlan("one");
    resolveUser({ send: async () => { sent = true; } });
    await job;
    expect(sent).to.equal(false);
  });
});

describe("Pacific reminder time", () => {
  it("uses Pacific calendar days independently of the host timezone", () => {
    expect(pacificDate(new Date("2026-01-02T07:30:00Z"))).to.equal("2026-01-01");
    expect(parseReminderTime("09:30", new Date("2026-01-01T16:00:00Z")))
      .to.equal(Date.parse("2026-01-01T17:30:00Z"));
    expect(parseReminderTime("09:30", new Date("2026-07-01T15:00:00Z")))
      .to.equal(Date.parse("2026-07-01T16:30:00Z"));
  });

  it("rejects invalid, past and nonexistent times, and handles repeated times", () => {
    const spring = new Date("2026-03-08T08:30:00Z");
    for (const value of ["9:30", "24:00", "12:60", "00:00", "02:30"]) {
      expect(() => parseReminderTime(value, spring)).to.throw();
    }
    expect(() => parseReminderTime("18:45", new Date("2026-12-15T03:10:00Z")))
      .to.throw("already passed");
    expect(parseReminderTime("01:30", new Date("2026-11-01T07:00:00Z")))
      .to.equal(Date.parse("2026-11-01T08:30:00Z"));
    expect(parseReminderTime("01:30", new Date("2026-11-01T08:45:00Z")))
      .to.equal(Date.parse("2026-11-01T09:30:00Z"));
    expect(() => parseReminderTime("01:30", new Date("2026-11-01T09:45:00Z")))
      .to.throw("already passed");
    expect(() => parseReminderTime("02:30", spring)).not.to.throw("already passed");
  });
});
