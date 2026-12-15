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
});
