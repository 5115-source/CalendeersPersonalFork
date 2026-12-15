import { expect } from "chai";
import ical from "node-ical";
import { findWeeklySummary } from "../src/services/canvasFeed.js";
import { formatWeeklySummary } from "../src/interactions/formatters.js";

const NOW = new Date("2026-10-30T20:00:00Z");
const DAY = 86400000;

function vevent({ uid, summary, start, url = "" }) {
  return [
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `SUMMARY:${summary}`,
    start,
    url ? `URL:${url}` : null,
    "END:VEVENT"
  ].filter(Boolean).join("\r\n");
}

const FEED = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  vevent({
    uid: "done-this-week",
    summary: "Assignment: Submitted essay [CSS 360 A]",
    start: "DTSTART:20261027T065900Z",
    url: "https://canvas.uw.edu/courses/1/assignments/1"
  }),
  vevent({
    uid: "done-long-ago",
    summary: "Assignment: Old submitted quiz [CSS 360 A]",
    start: "DTSTART:20261026T065900Z"
  }),
  vevent({
    uid: "still-missing",
    summary: "Assignment: Forgotten homework [CSS 360 A]",
    start: "DTSTART:20261028T065900Z"
  }),
  vevent({
    uid: "missing-too-old",
    summary: "Assignment: Ancient homework",
    start: "DTSTART:20260901T065900Z"
  }),
  vevent({
    uid: "due-next-week",
    summary: "Assignment: Upcoming project [CSS 360 A]",
    start: "DTSTART:20261103T065900Z"
  }),
  vevent({
    uid: "due-far-future",
    summary: "Assignment: Final exam",
    start: "DTSTART:20261215T065900Z"
  }),
  vevent({
    uid: "office-hours-1",
    summary: "Office hours",
    start: "DTSTART:20261102T200000Z"
  }),
  "END:VCALENDAR"
].join("\r\n");

describe("findWeeklySummary", () => {
  const calendar = ical.sync.parseICS(FEED);
  const completedTimes = {
    // Flagged done two days ago: counts for this week's summary.
    "done-this-week": NOW.getTime() - 2 * DAY,
    // Flagged done ten days ago: completed, but not part of this week.
    "done-long-ago": NOW.getTime() - 10 * DAY
  };

  it("buckets assignments into completed, missing, and upcoming", () => {
    const summary = findWeeklySummary(calendar, { now: NOW, completedTimes });

    expect(summary.completed.map(item => item.id))
      .to.deep.equal(["done-this-week"]);
    expect(summary.missing.map(item => item.id))
      .to.deep.equal(["still-missing"]);
    expect(summary.upcoming.map(item => item.id))
      .to.deep.equal(["due-next-week"]);
  });

  it("strips prefixes and extracts course names and Canvas links", () => {
    const summary = findWeeklySummary(calendar, { now: NOW, completedTimes });
    const [item] = summary.completed;

    expect(item.title).to.equal("Submitted essay");
    expect(item.courseName).to.equal("CSS 360 A");
    expect(item.url).to.equal("https://canvas.uw.edu/courses/1/assignments/1");
  });

  it("excludes legacy completions flagged at an unknown time", () => {
    const summary = findWeeklySummary(calendar, {
      now: NOW,
      completedTimes: { ...completedTimes, "done-this-week": 0 }
    });

    expect(summary.completed).to.deep.equal([]);
    // A completed assignment never shows up as missing or upcoming.
    expect(summary.missing.map(item => item.id))
      .to.deep.equal(["still-missing"]);
  });

  it("rejects an invalid week length", () => {
    expect(() => findWeeklySummary(calendar, { weekDays: 0 }))
      .to.throw("weekDays must be a positive integer");
  });
});

describe("formatWeeklySummary", () => {
  const item = (title, due) => ({
    id: title, title, courseName: "CSS 360 A", url: "", due, allDay: false
  });

  it("renders all three sections with counts", () => {
    const content = formatWeeklySummary({
      completed: [item("Submitted essay", NOW.getTime() - 3 * DAY)],
      missing: [item("Forgotten homework", NOW.getTime() - 2 * DAY)],
      upcoming: [item("Upcoming project", NOW.getTime() + 4 * DAY)]
    });

    expect(content).to.include("Your Weekly Summary");
    expect(content).to.include("Marked done this week: 1");
    expect(content).to.include("Submitted essay");
    expect(content).to.include("not marked done: 1");
    expect(content).to.include("Forgotten homework");
    expect(content).to.include("1 assignment due in the next 7 days");
    expect(content).to.include("Upcoming project");
  });

  it("celebrates an empty missing list and handles an empty week", () => {
    const content = formatWeeklySummary({
      completed: [], missing: [], upcoming: []
    });

    expect(content).to.include("Marked done this week: 0");
    expect(content).to.include("Nice work!");
    expect(content).to.include("No assignments due in the next 7 days.");
  });

  it("caps long lists and stays under the message limit", () => {
    const many = Array.from({ length: 30 }, (_, index) =>
      item(`Assignment ${index} ${"x".repeat(80)}`, NOW.getTime() + index));
    const content = formatWeeklySummary({
      completed: many, missing: many, upcoming: many
    });

    expect(content).to.include("…and 25 more");
    expect(content.length).to.be.at.most(2000);
  });
});
