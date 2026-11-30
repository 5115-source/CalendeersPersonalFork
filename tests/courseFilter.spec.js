import { expect } from "chai";
import axios from "axios";
import {
  getUpcomingEvents,
  getCourseName
} from "../src/services/canvasFeed.js";
import { formatUpcomingEvents } from "../src/events/interactionCreate.js";

describe("getCourseName", () => {
  it("extracts the trailing bracketed course from a Canvas summary", () => {
    expect(getCourseName("Assignment: Quiz 3 [CSS 360 A Au 25]"))
      .to.equal("CSS 360 A Au 25");
  });

  it("returns an empty string when there is no course bracket", () => {
    expect(getCourseName("Office hours")).to.equal("");
    expect(getCourseName("")).to.equal("");
    expect(getCourseName(null)).to.equal("");
  });

  it("only treats a trailing bracket as the course", () => {
    expect(getCourseName("Read [chapter 2] before class")).to.equal("");
  });
});

describe("getUpcomingEvents course filter", () => {
  const feedURL =
    "https://canvas.uw.edu/feeds/calendars/user_test.ics";

  const now = new Date("2026-11-26T20:00:00Z");

  const calendarICS = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:event-assignment-1
SUMMARY:Assignment: Quiz 3 [CSS 360 A Au 25]
DTSTART:20261128T075900Z
END:VEVENT
BEGIN:VEVENT
UID:event-assignment-2
SUMMARY:Assignment: Homework 5 [MATH 125 B]
DTSTART:20261129T075900Z
END:VEVENT
BEGIN:VEVENT
UID:event-assignment-3
SUMMARY:Assignment: Project draft [CSS 360 A Au 25]
DTSTART:20261130T075900Z
END:VEVENT
BEGIN:VEVENT
UID:event-calendar-4
SUMMARY:Office hours
DTSTART:20261128T200000Z
END:VEVENT
END:VCALENDAR`;

  let originalGet;

  beforeEach(() => {
    originalGet = axios.get;
    axios.get = async () => ({ data: calendarICS });
  });

  afterEach(() => {
    axios.get = originalGet;
  });

  it("returns only events for the requested course", async () => {
    const result = await getUpcomingEvents(feedURL, {
      now,
      course: "CSS 360"
    });

    expect(result.map(e => e.title)).to.have.members([
      "Assignment: Quiz 3",
      "Assignment: Project draft"
    ]);
  });

  it("matches the course case-insensitively and by partial name", async () => {
    const result = await getUpcomingEvents(feedURL, {
      now,
      course: "  math 125  "
    });

    expect(result).to.have.lengthOf(1);
    expect(result[0].title).to.equal("Assignment: Homework 5");
    expect(result[0].courseName).to.equal("MATH 125 B");
  });

  it("matches the course ignoring whitespace differences", async () => {
    const result = await getUpcomingEvents(feedURL, {
      now,
      course: "css360"
    });

    expect(result.map(e => e.title)).to.have.members([
      "Assignment: Quiz 3",
      "Assignment: Project draft"
    ]);
  });

  it("excludes events without a course when a filter is set", async () => {
    const result = await getUpcomingEvents(feedURL, {
      now,
      course: "CSS 360"
    });

    expect(result.map(e => e.title)).to.not.include("Office hours");
  });

  it("returns an empty list when no course matches", async () => {
    const result = await getUpcomingEvents(feedURL, {
      now,
      course: "BIO 180"
    });

    expect(result).to.deep.equal([]);
  });

  it("returns every event with its course name when no filter is set", async () => {
    const result = await getUpcomingEvents(feedURL, { now });

    expect(result).to.have.lengthOf(4);

    const officeHours = result.find(e => e.title === "Office hours");
    expect(officeHours.courseName).to.equal("");

    const quiz = result.find(e => e.title === "Assignment: Quiz 3");
    expect(quiz.courseName).to.equal("CSS 360 A Au 25");
  });
});

describe("formatUpcomingEvents course line", () => {
  it("shows the course when the event has one", () => {
    const start = Date.UTC(2026, 10, 28, 8, 0, 0);
    const content = formatUpcomingEvents(
      [
        { title: "Quiz 3", courseName: "CSS 360 A", start, allDay: false, location: "" },
        { title: "Office hours", courseName: "", start, allDay: false, location: "" }
      ],
      "Your Upcoming Assignments"
    );

    expect(content).to.include("🎓 CSS 360 A");
    expect(content.match(/🎓/g)).to.have.lengthOf(1);
  });
});
