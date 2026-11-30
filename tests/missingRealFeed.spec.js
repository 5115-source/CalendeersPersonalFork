import { expect } from "chai";
import ical from "node-ical";
import {
  findMissingAssignments,
  findDueReminders
} from "../src/services/canvasFeed.js";

// Regression tests for /missing against the format a real UW Canvas feed uses.
// A real feed has no "Assignment:" title prefix, marks assignments through
// the UID (event-assignment-<id>), and writes the URL as URL;VALUE=URI, which
// node-ical parses into an object ({ params, val }) instead of a string.

const NOW = new Date("2026-11-15T20:00:00Z");

function realFeed(...events) {
  return ical.sync.parseICS([
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Instructure//Canvas//EN",
    ...events.flatMap(({ uid, summary, start, url }) => [
      "BEGIN:VEVENT",
      `UID:${uid}`,
      `SUMMARY:${summary}`,
      `DTSTART:${start}`,
      url ? `URL;VALUE=URI:${url}` : null,
      "END:VEVENT"
    ].filter(Boolean)),
    "END:VCALENDAR"
  ].join("\r\n"));
}

const ASSIGNMENT = {
  uid: "event-assignment-987654",
  summary: "Bot Project Task #5 [CSS 360 A Au 26]",
  start: "20261113T075900Z",
  url: "https://canvas.uw.edu/calendar?include_contexts=course_1234&month=11&year=2026#assignment_987654"
};

const CALENDAR_EVENT = {
  uid: "event-calendar-event-555",
  summary: "CSS 360 Lecture [CSS 360 A Au 26]",
  start: "20261113T170000Z",
  url: "https://canvas.uw.edu/calendar?include_contexts=course_1234&month=11&year=2026#calendar_event_555"
};

describe("findMissingAssignments with a real Canvas feed", () => {
  it("finds overdue assignments in the real feed format", () => {
    const missing = findMissingAssignments(
      realFeed(ASSIGNMENT, CALENDAR_EVENT),
      { now: NOW }
    );

    expect(missing.map(item => item.id)).to.deep.equal(["event-assignment-987654"]);
    expect(missing[0].title).to.equal("Bot Project Task #5 [CSS 360 A Au 26]");
  });

  it("does not treat a regular calendar event as an assignment", () => {
    const missing = findMissingAssignments(realFeed(CALENDAR_EVENT), { now: NOW });

    expect(missing).to.be.empty;
  });

  it("links straight to the assignment page from the calendar URL", () => {
    const [item] = findMissingAssignments(realFeed(ASSIGNMENT), { now: NOW });

    expect(item.url).to.equal("https://canvas.uw.edu/courses/1234/assignments/987654");
    expect(item.url).to.not.include("[object Object]");
  });

  it("drops a link to a host other than canvas.uw.edu", () => {
    const [item] = findMissingAssignments(realFeed({
      ...ASSIGNMENT,
      url: "https://canvas.uw.edu.example.com/calendar?include_contexts=course_1234#assignment_987654"
    }), { now: NOW });

    expect(item.url).to.equal("");
  });

  it("drops a canvas.uw.edu link with a port or credentials", () => {
    for (const url of [
      "https://canvas.uw.edu:8443/courses/1234/assignments/987654",
      "https://user@canvas.uw.edu/courses/1234/assignments/987654",
      "https://user:secret@canvas.uw.edu/courses/1234/assignments/987654"
    ]) {
      const [item] = findMissingAssignments(realFeed({ ...ASSIGNMENT, url }), { now: NOW });

      expect(item.url, url).to.equal("");
    }
  });

  it("keeps a Canvas link that is not a calendar link as is", () => {
    const url = "https://canvas.uw.edu/courses/1234/assignments/987654";
    const [item] = findMissingAssignments(realFeed({ ...ASSIGNMENT, url }), { now: NOW });

    expect(item.url).to.equal(url);
  });

  it("detects a quiz by its URL;VALUE=URI link when the UID is generic", () => {
    const missing = findMissingAssignments(realFeed(
      {
        uid: "other-1",
        summary: "Weekly check-in",
        start: "20261113T075900Z",
        url: "https://canvas.uw.edu/courses/1234/quizzes/42"
      },
      { uid: "other-2", summary: "Club meeting", start: "20261113T075900Z" }
    ), { now: NOW });

    expect(missing.map(item => item.id)).to.deep.equal(["other-1"]);
  });
});

describe("findDueReminders with a real Canvas feed", () => {
  it("links straight to the assignment page from the calendar URL", () => {
    // Two calendar days after now in any local timezone.
    const reminders = findDueReminders(realFeed(
      { ...ASSIGNMENT, start: "20261128T180000Z" },
      { ...CALENDAR_EVENT, start: "20261128T180000Z" }
    ), { now: new Date("2026-11-26T20:00:00Z") });

    expect(reminders.map(item => item.id)).to.deep.equal(["event-assignment-987654"]);
    expect(reminders[0].url).to.equal("https://canvas.uw.edu/courses/1234/assignments/987654");
  });
});
