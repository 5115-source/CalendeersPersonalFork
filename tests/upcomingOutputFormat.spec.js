import { expect } from "chai";
import axios from "axios";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MessageFlags } from "discord.js";
import readyEvent from "../src/events/ready.js";
import interactionEvent from "../src/events/interactionCreate.js";
import { formatUpcomingAssignments } from "../src/interactions/formatters.js";
import { saveCalendar } from "../src/services/calendarStore.js";

const url = "https://canvas.uw.edu/feeds/calendars/user_format_test.ics";
const feed = [
  "BEGIN:VCALENDAR", "VERSION:2.0",
  "BEGIN:VEVENT", "UID:assignment-1",
  "SUMMARY:Assignment: Late math [MATH 125]",
  "DTSTART:20990104T180000Z", "END:VEVENT",
  "BEGIN:VEVENT", "UID:assignment-2",
  "SUMMARY:Assignment: Early history [HIST 101]",
  "DTSTART:20990102T180000Z", "END:VEVENT",
  "BEGIN:VEVENT", "UID:assignment-3",
  "SUMMARY:Assignment: Middle math [MATH 125]",
  "DTSTART:20990103T180000Z", "END:VEVENT",
  "BEGIN:VEVENT", "UID:assignment-4",
  "SUMMARY:Assignment: Unassigned work",
  "DTSTART:20990105T180000Z", "END:VEVENT",
  "BEGIN:VEVENT", "UID:meeting-1",
  "SUMMARY:Lecture [MATH 125]",
  "DTSTART:20990102T170000Z", "END:VEVENT",
  "END:VCALENDAR"
].join("\r\n");

const items = [
  { title: "Late math", courseName: "MATH 125", start: 4, allDay: false },
  { title: "Unassigned work", courseName: "", start: 5, allDay: false },
  { title: "Early history", courseName: "HIST 101", start: 2, allDay: false },
  { title: "Middle math", courseName: "MATH 125", start: 3, allDay: false }
];

function command(options = {}) {
  const request = {
    user: { id: "format-user" },
    commandName: "upcoming-assignments",
    options: {
      getInteger: key => options[key] ?? null,
      getString: key => options[key] ?? null
    },
    isChatInputCommand: () => true,
    isStringSelectMenu: () => false,
    isModalSubmit: () => false,
    deferReply: async value => { request.deferred = value; },
    editReply: async value => { request.response = value; }
  };
  return request;
}

describe("/upcoming-assignments output-format", () => {
  let directory;
  let previousDirectory;
  let previousKey;
  let originalGet;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), "calendeers-format-"));
    previousDirectory = process.env.CALENDAR_DATA_DIR;
    previousKey = process.env.CALENDAR_ENCRYPTION_KEY;
    process.env.CALENDAR_DATA_DIR = directory;
    process.env.CALENDAR_ENCRYPTION_KEY = "a".repeat(64);
    originalGet = axios.get;
    axios.get = async () => ({ data: feed });
  });

  afterEach(() => {
    axios.get = originalGet;
    if (previousDirectory === undefined) delete process.env.CALENDAR_DATA_DIR;
    else process.env.CALENDAR_DATA_DIR = previousDirectory;
    if (previousKey === undefined) delete process.env.CALENDAR_ENCRYPTION_KEY;
    else process.env.CALENDAR_ENCRYPTION_KEY = previousKey;
    fs.rmSync(directory, { recursive: true, force: true });
  });

  it("registers a dropdown with the two supported choices", async () => {
    let registered;
    const client = {
      user: { username: "Bot" },
      guilds: { cache: new Map([["guild", {
        name: "Test Guild",
        commands: { set: async commands => { registered = commands; } }
      }]]) },
      users: { cache: new Map() }
    };
    const timeout = globalThis.setTimeout;
    globalThis.setTimeout = () => 0;
    try {
      await readyEvent.execute(client);
    } finally {
      globalThis.setTimeout = timeout;
    }
    const options = registered.find(entry => entry.name === "upcoming-assignments").options;
    expect(options.find(option => option.name === "output-format")).to.include({
      type: 3, required: false
    });
    expect(options.find(option => option.name === "output-format").choices.map(choice => choice.value))
      .to.deep.equal(["due-date", "by-class"]);
  });

  it("lists all assignments chronologically by default, excluding other events", async () => {
    saveCalendar("format-user", url);
    // Use a fixed-time feed for the handler by substituting dates just ahead of today.
    axios.get = async () => ({ data: feed.replace(/2099010([2-5])T/g, (_, day) => {
      const due = new Date(Date.now() + (Number(day) - 1) * 86400000);
      return due.toISOString().slice(0, 10).replace(/-/g, "") + "T";
    }) });
    const request = command({ "number-of-days": 7 });
    await interactionEvent.execute(request);
    expect(request.deferred.flags).to.equal(MessageFlags.Ephemeral);
    const content = request.response.content;
    expect(content.indexOf("Early history")).to.be.lessThan(content.indexOf("Middle math"));
    expect(content.indexOf("Middle math")).to.be.lessThan(content.indexOf("Late math"));
    expect(content.indexOf("Late math")).to.be.lessThan(content.indexOf("Unassigned work"));
    expect(content).not.to.include("Lecture");
    expect(request.response.allowedMentions).to.deep.equal({ parse: [] });
  });

  it("groups by course and retains due-date order within each class", () => {
    const text = formatUpcomingAssignments(items, "Upcoming", "by-class");
    expect(text.indexOf("HIST 101")).to.be.lessThan(text.indexOf("MATH 125"));
    expect(text.indexOf("MATH 125")).to.be.lessThan(text.indexOf("Other / Unassigned"));
    expect(text.indexOf("Middle math")).to.be.lessThan(text.indexOf("Late math"));
    expect(text.match(/🎓/g)).to.have.lengthOf(3);
  });

  it("applies the course filter in grouped mode", async () => {
    saveCalendar("format-user", url);
    axios.get = async () => ({ data: feed.replace(/2099010([2-5])T/g, (_, day) => {
      const due = new Date(Date.now() + (Number(day) - 1) * 86400000);
      return due.toISOString().slice(0, 10).replace(/-/g, "") + "T";
    }) });
    const request = command({
      "number-of-days": 7, course: "math 125", "output-format": "by-class"
    });
    await interactionEvent.execute(request);
    expect(request.response.content).to.include("🎓 **MATH 125**");
    expect(request.response.content).to.include("Middle math");
    expect(request.response.content).to.not.include("Early history");
  });

  it("rejects bad options without fetching the feed", async () => {
    saveCalendar("format-user", url);
    let requests = 0;
    axios.get = async () => { requests++; return { data: feed }; };
    for (const options of [
      { "number-of-days": 0, "output-format": "by-class" },
      { "number-of-days": 7, "output-format": "unknown" },
      { "number-of-days": 7, course: "   " },
      { "number-of-days": 7, course: "x".repeat(101) }
    ]) {
      const request = command(options);
      await interactionEvent.execute(request);
      expect(request.response).to.be.a("string");
      expect(request.response).to.match(/Please/);
    }
    expect(requests).to.equal(0);
  });

  it("caps large grouped replies and reports omitted assignments", () => {
    const many = Array.from({ length: 100 }, (_, i) => ({
      title: `Assignment ${i}`, courseName: i % 2 ? "Math" : "History",
      start: i * 1000, allDay: false
    }));
    const text = formatUpcomingAssignments(many, "Upcoming", "by-class");
    expect(text.length).to.be.at.most(1900);
    expect(text).to.match(/…and \d+ more$/);
    expect(() => formatUpcomingAssignments(items, "Upcoming", "bad")).to.throw(RangeError);
  });
});