import { expect } from "chai";
import { parseClassSchedule, ScheduleError } from "../src/services/classSchedule.js";

function calendar(lines) {
  return ["BEGIN:VCALENDAR", "VERSION:2.0", ...lines, "END:VCALENDAR"].join("\r\n");
}

function event(fields) {
  return ["BEGIN:VEVENT", ...fields, "END:VEVENT"];
}

// Shaped like a Canvas calendar feed export: timed assignments, a holiday,
// and class meetings whose titles are written differently.
const canvasCalendar = calendar([
  "PRODID:icalendar-ruby",
  "CALSCALE:GREGORIAN",
  "METHOD:PUBLISH",
  "X-WR-CALNAME:Test Student Calendar (Canvas)",
  ...event([
    "UID:event-assignment-1001",
    "DTSTART:20261104T075900Z",
    "DTEND:20261104T075900Z",
    "SUMMARY:Lab 1 [CSS 360 D]"
  ]),
  ...event([
    "UID:event-calendar-event-2001",
    "DTSTART:20261103T203000Z",
    "DTEND:20261103T223000Z",
    "SUMMARY:Class Meeting [CSS 360 D]"
  ]),
  ...event([
    "UID:event-calendar-event-2002",
    "DTSTART:20261105T203000Z",
    "DTEND:20261105T223000Z",
    "SUMMARY:CSS360D Class Meeting [CSS 360 D]"
  ]),
  ...event([
    "UID:event-calendar-event-2003",
    "DTSTART;VALUE=DATE:20261111",
    "DTEND;VALUE=DATE:20261112",
    "SUMMARY:Veterans Day [ENGL 131 B]"
  ])
]);

// Shaped like a Register.UW "UW Schedule" export: one weekly event per class.
const registerCalendar = calendar([
  "PRODID:-//University of Washington//UW Schedule//EN",
  "CALSCALE:GREGORIAN",
  "X-WR-CALNAME:UW Schedule",
  ...event([
    "UID:2026-4-10001-1@uw.edu",
    "DTSTART;TZID=America/Los_Angeles:20260930T093000",
    "DTEND;TZID=America/Los_Angeles:20260930T102000",
    "RRULE:FREQ=WEEKLY;UNTIL=20261212T075959Z;BYDAY=MO,WE",
    "SUMMARY:CSE 331 A",
    "LOCATION:CSE2 G01"
  ]),
  ...event([
    "UID:2026-4-10002-1@uw.edu",
    "DTSTART;TZID=America/Los_Angeles:20260929T113000",
    "DTEND;TZID=America/Los_Angeles:20260929T125000",
    "RRULE:FREQ=WEEKLY;UNTIL=20261212T075959Z;BYDAY=TU,TH",
    "SUMMARY:MATH 125 A",
    "LOCATION:SAV 131"
  ]),
  ...event([
    "UID:2026-4-10003-1@uw.edu",
    "DTSTART;TZID=America/Los_Angeles:20260929T143000",
    "DTEND;TZID=America/Los_Angeles:20260929T155000",
    "RRULE:FREQ=WEEKLY;UNTIL=20261212T075959Z;BYDAY=TU,TH",
    "SUMMARY:ENGL 131 B",
    "LOCATION:MGH 241"
  ])
]);

function weekly(summary, day, start, end, location = "MGH 241") {
  return event([
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `RRULE:FREQ=WEEKLY;BYDAY=${day}`,
    `SUMMARY:${summary}`,
    `LOCATION:${location}`
  ]);
}

describe("parseClassSchedule with Canvas calendar files", () => {
  it("rejects a Canvas calendar file and asks for the Register.UW file", () => {
    expect(() => parseClassSchedule(canvasCalendar))
      .to.throw(ScheduleError)
      .with.property("message")
      .that.matches(/Canvas calendar/)
      .and.matches(/Register\.UW/);
  });

  it("recognizes a Canvas calendar file by its event IDs alone", () => {
    const withoutName = canvasCalendar.replace(/X-WR-CALNAME:.*\r\n/, "");

    expect(withoutName).to.not.include("X-WR-CALNAME");
    expect(() => parseClassSchedule(withoutName)).to.throw(ScheduleError, /Canvas calendar/);
  });

  it("recognizes a Canvas calendar file by its calendar name alone", () => {
    const withOtherIds = canvasCalendar.replace(/UID:event-/g, "UID:x-");

    expect(withOtherIds).to.not.include("UID:event-");
    expect(() => parseClassSchedule(withOtherIds)).to.throw(ScheduleError, /Canvas calendar/);
  });

  it("does not repeat anything from the file in the error message", () => {
    let message = "";

    try {
      parseClassSchedule(canvasCalendar);
    } catch (error) {
      message = error.message;
    }

    expect(message).to.not.equal("");
    expect(message).to.not.include("CSS 360 D");
    expect(message).to.not.include("Lab 1");
    expect(message).to.not.include("Test Student");
  });
});

describe("parseClassSchedule with differently written class names", () => {
  it("shows names that differ only in spacing as one class", () => {
    const result = parseClassSchedule(calendar([
      ...weekly("CSS 360 D", "MO", "20261102T203000Z", "20261102T223000Z"),
      ...weekly("CSS360 D", "WE", "20261104T203000Z", "20261104T223000Z")
    ]));

    expect(result.courses).to.have.lengthOf(1);
    expect(result.courses[0].name).to.equal("CSS 360 D");
    expect(result.courses[0].meetings.map(m => m.days)).to.deep.equal([["MO"], ["WE"]]);
  });

  it("shows names that differ in spacing and letter case as one class", () => {
    const result = parseClassSchedule(calendar([
      ...weekly("CSS 360 D", "MO", "20261102T203000Z", "20261102T223000Z"),
      ...weekly("CSS360D", "WE", "20261104T203000Z", "20261104T223000Z"),
      ...weekly("css  360 d", "FR", "20261106T203000Z", "20261106T223000Z"),
      ...weekly("MATH 125 A", "TU", "20261103T193000Z", "20261103T205000Z")
    ]));

    expect(result.courses.map(c => c.name)).to.deep.equal(["CSS 360 D", "MATH 125 A"]);
    expect(result.courses[0].meetings).to.have.lengthOf(3);
  });

  it("lists a meeting once when it appears under both spellings", () => {
    const result = parseClassSchedule(calendar([
      ...weekly("CSS 360 D", "MO", "20261102T203000Z", "20261102T223000Z"),
      ...weekly("CSS360 D", "MO", "20261102T203000Z", "20261102T223000Z")
    ]));

    expect(result.courses).to.have.lengthOf(1);
    expect(result.courses[0].meetings).to.have.lengthOf(1);
  });

  it("keeps different sections of the same course as different classes", () => {
    const result = parseClassSchedule(calendar([
      ...weekly("CSS 360 A", "MO", "20261102T170000Z", "20261102T190000Z"),
      ...weekly("CSS 360 D", "MO", "20261102T203000Z", "20261102T223000Z")
    ]));

    expect(result.courses.map(c => c.name)).to.deep.equal(["CSS 360 A", "CSS 360 D"]);
  });
});

describe("parseClassSchedule with a Register.UW file", () => {
  it("still lists each class once with its days, times, and location", () => {
    const result = parseClassSchedule(registerCalendar);

    expect(result.courses.map(c => c.name)).to.deep.equal(["CSE 331 A", "ENGL 131 B", "MATH 125 A"]);
    expect(result.courses.map(c => c.meetings.length)).to.deep.equal([1, 1, 1]);
    expect(result.courses[1].meetings[0]).to.deep.equal({
      days: ["TU", "TH"],
      start: 14 * 60 + 30,
      end: 15 * 60 + 50,
      location: "MGH 241"
    });
  });
});
