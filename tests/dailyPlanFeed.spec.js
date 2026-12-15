import { expect } from "chai";
import axios from "axios";
import { getUpcomingEvents } from "../src/services/canvasFeed.js";

describe("Daily plan assignment feed", () => {
  const originalGet = axios.get;
  afterEach(() => { axios.get = originalGet; });

  it("filters meetings and completed work, keeps today's all-day assignment, and sorts by due date", async () => {
    axios.get = async () => ({ data: [
      "BEGIN:VCALENDAR", "VERSION:2.0",
      "BEGIN:VEVENT", "UID:event-assignment-later", "SUMMARY:Assignment: Later [CSS 2]",
      "DTSTART:20260703T120000Z", "END:VEVENT",
      "BEGIN:VEVENT", "UID:meeting", "SUMMARY:Class meeting",
      "DTSTART:20260702T120000Z", "END:VEVENT",
      "BEGIN:VEVENT", "UID:event-assignment-done", "SUMMARY:Assignment: Done",
      "DTSTART:20260702T130000Z", "END:VEVENT",
      "BEGIN:VEVENT", "UID:event-assignment-today", "SUMMARY:Assignment: Today [CSS 1]",
      "DTSTART;VALUE=DATE:20260701", "END:VEVENT",
      "END:VCALENDAR"
    ].join("\r\n") });
    const items = await getUpcomingEvents("https://canvas.uw.edu/feeds/calendars/user_test.ics", {
      now: new Date("2026-07-01T20:00:00Z"), assignmentsOnly: true,
      completedIds: ["event-assignment-done"], numberOfDays: 30
    });
    expect(items.map(item => item.id)).to.deep.equal(["event-assignment-today", "event-assignment-later"]);
    expect(items[0]).to.include({ title: "Today", courseName: "CSS 1", allDay: true });
  });

  it("uses upstream Canvas URL classification while keeping planner and upcoming behavior distinct", async () => {
    axios.get = async () => ({ data: [
      "BEGIN:VCALENDAR", "VERSION:2.0",
      "BEGIN:VEVENT", "UID:event-calendar-real", "SUMMARY:Assignment: Work [CSS 1]",
      "DTSTART:20260703T120000Z",
      "URL;VALUE=URI:https://canvas.uw.edu/calendar?include_contexts=course_1#assignment_2",
      "END:VEVENT",
      "BEGIN:VEVENT", "UID:event-calendar-quiz", "SUMMARY:Quiz [CSS 1]",
      "DTSTART:20260702T120000Z",
      "URL;VALUE=URI:https://canvas.uw.edu/courses/1/quizzes/3",
      "END:VEVENT",
      "END:VCALENDAR"
    ].join("\r\n") });
    const options = { now: new Date("2026-07-01T20:00:00Z"), assignmentsOnly: true };
    const upcoming = await getUpcomingEvents("https://canvas.uw.edu/feeds/calendars/user_test.ics", options);
    expect(upcoming.map(item => item.title)).to.deep.equal(["Quiz", "Assignment: Work"]);
    expect(upcoming.every(item => item.type === "assignment")).to.equal(true);
    const plan = await getUpcomingEvents("https://canvas.uw.edu/feeds/calendars/user_test.ics", {
      ...options, completedIds: ["event-calendar-real"]
    });
    expect(plan.map(item => item.id)).to.deep.equal(["event-calendar-quiz"]);
    expect(plan[0].type).to.equal("assignment");
  });
});
