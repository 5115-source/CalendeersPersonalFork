import { expect } from "chai";
import axios from "axios";
import ical from "node-ical";
import {
  getUpcomingEvents, findMissingAssignments, findDueReminders
} from "../src/services/canvasFeed.js";

const feedURL = "https://canvas.uw.edu/feeds/calendars/user_test.ics";
const now = new Date("2026-11-26T20:00:00Z");

function vevent(uid, summary, extras = []) {
  return [
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `SUMMARY:${summary}`,
    "DTSTART:20261128T180000Z",
    ...extras,
    "END:VEVENT"
  ].join("\r\n");
}

const feed = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  vevent("event-calendar-class", "Lecture [CSS 360 A]"),
  vevent("event-calendar-office", "Office hours [CSS 360 A]"),
  vevent("event-calendar-prefix", "Assignment: Homework [CSS 360 A]"),
  vevent("event-calendar-link", "Reading", [
    "URL:https://canvas.uw.edu/courses/1/assignments/2"
  ]),
  vevent("event-calendar-desc", "Project", [
    "DESCRIPTION:See https://canvas.uw.edu/courses/1/assignments/3"
  ]),
  vevent("event-quiz-4", "Quiz 4 [CSS 360 A]"),
  vevent("event-calendar-quizlink", "Check-in", [
    "URL:https://canvas.uw.edu/courses/1/quizzes/5"
  ]),
  vevent("event-calendar-discussion", "Discussion [MATH 125]"),
  "END:VCALENDAR"
].join("\r\n");

describe("Canvas assignment and event classification", () => {
  let originalGet;

  beforeEach(() => {
    originalGet = axios.get;
    axios.get = async () => ({ data: feed });
  });

  afterEach(() => {
    axios.get = originalGet;
  });

  it("preserves all events for /schedule and labels their kind", async () => {
    const events = await getUpcomingEvents(feedURL, { now });
    expect(events).to.have.lengthOf(8);
    expect(events.find(item => item.title === "Lecture").type).to.equal("event");
    expect(events.find(item => item.title === "Assignment: Homework").type)
      .to.equal("assignment");
  });

  it("includes only assignments and quizzes when requested", async () => {
    const events = await getUpcomingEvents(feedURL, { now, assignmentsOnly: true });
    expect(events.map(item => item.title)).to.have.members([
      "Assignment: Homework", "Reading", "Project", "Quiz 4", "Check-in"
    ]);
    expect(events.every(item => item.type === "assignment")).to.equal(true);
  });

  it("applies the course filter after excluding non-assignments", async () => {
    const events = await getUpcomingEvents(feedURL, {
      now, assignmentsOnly: true, course: "css360"
    });
    expect(events.map(item => item.title)).to.have.members([
      "Assignment: Homework", "Quiz 4"
    ]);
  });

  it("can show only non-assignment calendar events", async () => {
    const events = await getUpcomingEvents(feedURL, { now, excludeAssignments: true });
    expect(events.map(item => item.title)).to.have.members([
      "Lecture", "Office hours", "Discussion"
    ]);
  });

  it("uses the same assignment markers for missing work and reminders", () => {
    const calendar = ical.sync.parseICS(feed);
    const assignmentIds = [
      "event-calendar-prefix", "event-calendar-link", "event-calendar-desc",
      "event-quiz-4", "event-calendar-quizlink"
    ];
    expect(findDueReminders(calendar, { now }).map(item => item.id))
      .to.have.members(assignmentIds);
    expect(findMissingAssignments(calendar, {
      now: new Date("2026-11-30T20:00:00Z")
    }).map(item => item.id)).to.have.members(assignmentIds);
  });

  it("returns no assignments when the feed contains only classes", async () => {
    axios.get = async () => ({ data: [
      "BEGIN:VCALENDAR", "VERSION:2.0",
      vevent("event-calendar-class", "Lecture [CSS 360 A]"),
      "END:VCALENDAR"
    ].join("\r\n") });
    expect(await getUpcomingEvents(feedURL, { now, assignmentsOnly: true }))
      .to.deep.equal([]);
  });
});