import { expect } from "chai";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEST_DATA_DIR = path.resolve(__dirname, "../test-data");

function getTestFiles() {
    return {
        CALENDAR_FILE: path.resolve(TEST_DATA_DIR, "calendar-links.json"),
        SCHEDULE_FILE: path.resolve(TEST_DATA_DIR, "class-schedules.json"),
        COMPLETED_FILE: path.resolve(TEST_DATA_DIR, "completed-assignments.json"),
    };
}

function setupTestEnvironment() {
    process.env.CALENDAR_DATA_DIR = TEST_DATA_DIR;

    if (fs.existsSync(TEST_DATA_DIR)) {
        try {
            const files = fs.readdirSync(TEST_DATA_DIR);
            for (const file of files) {
                fs.unlinkSync(path.join(TEST_DATA_DIR, file));
            }
        } catch {
            // ignore
        }
    }

    if (!fs.existsSync(TEST_DATA_DIR)) {
        fs.mkdirSync(TEST_DATA_DIR, { recursive: true, mode: 0o700 });
    }
}

function cleanupTestEnvironment() {
    const { CALENDAR_FILE, SCHEDULE_FILE, COMPLETED_FILE } = getTestFiles();

    if (fs.existsSync(CALENDAR_FILE)) fs.unlinkSync(CALENDAR_FILE);
    if (fs.existsSync(SCHEDULE_FILE)) fs.unlinkSync(SCHEDULE_FILE);
    if (fs.existsSync(COMPLETED_FILE)) fs.unlinkSync(COMPLETED_FILE);
    if (fs.existsSync(`${CALENDAR_FILE}.tmp`)) fs.unlinkSync(`${CALENDAR_FILE}.tmp`);
    if (fs.existsSync(`${SCHEDULE_FILE}.tmp`)) fs.unlinkSync(`${SCHEDULE_FILE}.tmp`);
    if (fs.existsSync(`${COMPLETED_FILE}.tmp`)) fs.unlinkSync(`${COMPLETED_FILE}.tmp`);

    if (fs.existsSync(TEST_DATA_DIR)) {
        try {
            const files = fs.readdirSync(TEST_DATA_DIR);
            for (const file of files) {
                fs.unlinkSync(path.join(TEST_DATA_DIR, file));
            }
            fs.rmdirSync(TEST_DATA_DIR);
        } catch {
            // ignore errors
        }
    }
}

describe("Calendar Store", function () {
    beforeEach(function () {
        process.env.CALENDAR_ENCRYPTION_KEY =
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

        setupTestEnvironment();
    });

    afterEach(function () {
        cleanupTestEnvironment();
        delete process.env.CALENDAR_DATA_DIR;
    });

    describe("saveCalendar and getCalendar", function () {
        it("should save and retrieve a calendar URL for a user", async function () {
            const userId = "123456789";
            const url = "https://canvas.uw.edu/feeds/calendars/user_test.ics";

            const { saveCalendar, getCalendar } = await import(
                "../src/services/calendarStore.js"
            );
            saveCalendar(userId, url);
            const retrieved = getCalendar(userId);

            expect(retrieved).to.equal(url);
        });

        it("should return null for non-existent user", async function () {
            const { getCalendar } = await import(
                "../src/services/calendarStore.js"
            );
            const result = getCalendar("non-existent-user");

            expect(result).to.be.null;
        });

        it("should encrypt the calendar URL in storage", async function () {
            const userId = "123456789";
            const url = "https://canvas.uw.edu/feeds/calendars/user_test.ics";

            const { saveCalendar } = await import(
                "../src/services/calendarStore.js"
            );
            saveCalendar(userId, url);

            const { CALENDAR_FILE } = getTestFiles();
            if (fs.existsSync(CALENDAR_FILE)) {
                const rawData = JSON.parse(fs.readFileSync(CALENDAR_FILE, "utf8"));
                const storedValue = rawData[userId];

                expect(storedValue).to.exist;
                expect(storedValue.iv).to.exist;
                expect(storedValue.tag).to.exist;
                expect(storedValue.value).to.exist;
                expect(storedValue.value).to.not.include(url);
            }
        });

        it("should handle multiple users independently", async function () {
            const user1 = "user1";
            const user2 = "user2";
            const url1 = "https://canvas.uw.edu/feeds/calendars/user_1.ics";
            const url2 = "https://canvas.uw.edu/feeds/calendars/user_2.ics";

            const { saveCalendar, getCalendar } = await import(
                "../src/services/calendarStore.js"
            );
            saveCalendar(user1, url1);
            saveCalendar(user2, url2);

            expect(getCalendar(user1)).to.equal(url1);
            expect(getCalendar(user2)).to.equal(url2);
        });

        it("should update an existing calendar URL", async function () {
            const userId = "123456789";
            const url1 = "https://canvas.uw.edu/feeds/calendars/user_1.ics";
            const url2 = "https://canvas.uw.edu/feeds/calendars/user_2.ics";

            const { saveCalendar, getCalendar } = await import(
                "../src/services/calendarStore.js"
            );
            saveCalendar(userId, url1);
            saveCalendar(userId, url2);

            expect(getCalendar(userId)).to.equal(url2);
        });

        it("should persist data across multiple operations", async function () {
            const userId = "123456789";
            const url = "https://canvas.uw.edu/feeds/calendars/user_test.ics";

            const { saveCalendar, getCalendar } = await import(
                "../src/services/calendarStore.js"
            );
            saveCalendar(userId, url);

            const retrieved1 = getCalendar(userId);
            const retrieved2 = getCalendar(userId);

            expect(retrieved1).to.equal(url);
            expect(retrieved2).to.equal(url);
        });

        it("should handle special characters in URLs", async function () {
            const userId = "123456789";
            const url =
                "https://canvas.uw.edu/feeds/calendars/user_test123!@#$%^&*().ics";

            const { saveCalendar, getCalendar } = await import(
                "../src/services/calendarStore.js"
            );
            saveCalendar(userId, url);
            const retrieved = getCalendar(userId);

            expect(retrieved).to.equal(url);
        });

        it("should handle very long URLs", async function () {
            const userId = "123456789";
            const longPath = "a".repeat(2000);
            const url = `https://canvas.uw.edu/feeds/calendars/${longPath}.ics`;

            const { saveCalendar, getCalendar } = await import(
                "../src/services/calendarStore.js"
            );
            saveCalendar(userId, url);
            const retrieved = getCalendar(userId);

            expect(retrieved).to.equal(url);
        });
    });

    describe("removeCalendar", function () {
        it("should remove a calendar for a user", async function () {
            const userId = "123456789";
            const url = "https://canvas.uw.edu/feeds/calendars/user_test.ics";

            const { saveCalendar, removeCalendar, getCalendar } = await import(
                "../src/services/calendarStore.js"
            );
            saveCalendar(userId, url);
            const removed = removeCalendar(userId);

            expect(removed).to.be.true;
            expect(getCalendar(userId)).to.be.null;
        });

        it("should return false when removing non-existent user", async function () {
            const { removeCalendar } = await import(
                "../src/services/calendarStore.js"
            );
            const result = removeCalendar("non-existent-user");

            expect(result).to.be.false;
        });

        it("should not affect other users", async function () {
            const user1 = "user1";
            const user2 = "user2";
            const url1 = "https://canvas.uw.edu/feeds/calendars/user_1.ics";
            const url2 = "https://canvas.uw.edu/feeds/calendars/user_2.ics";

            const { saveCalendar, removeCalendar, getCalendar } = await import(
                "../src/services/calendarStore.js"
            );
            saveCalendar(user1, url1);
            saveCalendar(user2, url2);
            removeCalendar(user1);

            expect(getCalendar(user1)).to.be.null;
            expect(getCalendar(user2)).to.equal(url2);
        });
    });

    describe("saveSchedule and getSchedule", function () {
        it("should save and retrieve a class schedule for a user", async function () {
            const userId = "123456789";
            const schedule = {
                courses: [
                    {
                        name: "CSS 360",
                        meetings: [
                            { days: ["MO", "WE"], time: 1080, location: "Lib" },
                        ],
                    },
                ],
            };

            const { saveSchedule, getSchedule } = await import(
                "../src/services/calendarStore.js"
            );
            saveSchedule(userId, schedule);
            const retrieved = getSchedule(userId);

            expect(retrieved).to.deep.equal(schedule);
        });

        it("should return null for non-existent user schedule", async function () {
            const { getSchedule } = await import(
                "../src/services/calendarStore.js"
            );
            const result = getSchedule("non-existent-user");

            expect(result).to.be.null;
        });

        it("should encrypt the schedule in storage", async function () {
            const userId = "123456789";
            const schedule = {
                courses: [
                    {
                        name: "CSS 360",
                        meetings: [
                            { days: ["MO", "WE"], time: 1080, location: "Lib" },
                        ],
                    },
                ],
            };

            const { saveSchedule } = await import(
                "../src/services/calendarStore.js"
            );
            saveSchedule(userId, schedule);

            const { SCHEDULE_FILE } = getTestFiles();
            if (fs.existsSync(SCHEDULE_FILE)) {
                const rawData = JSON.parse(fs.readFileSync(SCHEDULE_FILE, "utf8"));
                const storedValue = rawData[userId];

                expect(storedValue).to.exist;
                expect(storedValue.iv).to.exist;
                expect(storedValue.tag).to.exist;
                expect(storedValue.value).to.exist;
            }
        });

        it("should handle multiple courses", async function () {
            const userId = "123456789";
            const schedule = {
                courses: [
                    {
                        name: "CSS 360",
                        meetings: [
                            { days: ["MO", "WE"], time: 1080, location: "Lib" },
                        ],
                    },
                    {
                        name: "INFO 349",
                        meetings: [
                            { days: ["TU", "TH"], time: 900, location: "EEB" },
                        ],
                    },
                ],
            };

            const { saveSchedule, getSchedule } = await import(
                "../src/services/calendarStore.js"
            );
            saveSchedule(userId, schedule);
            const retrieved = getSchedule(userId);

            expect(retrieved.courses).to.have.lengthOf(2);
            expect(retrieved.courses[0].name).to.equal("CSS 360");
            expect(retrieved.courses[1].name).to.equal("INFO 349");
        });

        it("should update an existing schedule", async function () {
            const userId = "123456789";
            const schedule1 = { courses: [{ name: "CSS 360" }] };
            const schedule2 = { courses: [{ name: "INFO 349" }] };

            const { saveSchedule, getSchedule } = await import(
                "../src/services/calendarStore.js"
            );
            saveSchedule(userId, schedule1);
            saveSchedule(userId, schedule2);

            const retrieved = getSchedule(userId);
            expect(retrieved.courses[0].name).to.equal("INFO 349");
        });

        it("should handle empty course list", async function () {
            const userId = "123456789";
            const schedule = { courses: [] };

            const { saveSchedule, getSchedule } = await import(
                "../src/services/calendarStore.js"
            );
            saveSchedule(userId, schedule);
            const retrieved = getSchedule(userId);

            expect(retrieved.courses).to.be.an("array").that.is.empty;
        });

        it("should handle complex schedule objects", async function () {
            const userId = "123456789";
            const schedule = {
                courses: [
                    {
                        name: "CSS 360",
                        meetings: [
                            {
                                days: ["MO", "WE"],
                                time: 1080,
                                location: "Lib 123",
                                instructor: "Dr. Smith",
                            },
                        ],
                    },
                ],
            };

            const { saveSchedule, getSchedule } = await import(
                "../src/services/calendarStore.js"
            );
            saveSchedule(userId, schedule);
            const retrieved = getSchedule(userId);

            expect(retrieved.courses[0].meetings[0].instructor).to.equal(
                "Dr. Smith"
            );
        });
    });

    describe("removeSchedule", function () {
        it("should remove a schedule for a user", async function () {
            const userId = "123456789";
            const schedule = { courses: [] };

            const { saveSchedule, removeSchedule, getSchedule } = await import(
                "../src/services/calendarStore.js"
            );
            saveSchedule(userId, schedule);
            const removed = removeSchedule(userId);

            expect(removed).to.be.true;
            expect(getSchedule(userId)).to.be.null;
        });

        it("should return false when removing non-existent schedule", async function () {
            const { removeSchedule } = await import(
                "../src/services/calendarStore.js"
            );
            const result = removeSchedule("non-existent-user");

            expect(result).to.be.false;
        });
    });

    describe("getCompletedAssignments and markAssignmentsCompleted", function () {
        it("should return empty array for user with no completed assignments",
            async function () {
                const { getCompletedAssignments } = await import(
                    "../src/services/calendarStore.js"
                );
                const result = getCompletedAssignments("new-user");

                expect(result).to.be.an("array").that.is.empty;
            }
        );

        it("should mark assignments as completed", async function () {
            const userId = "123456789";
            const assignmentIds = ["assignment-1", "assignment-2"];

            const { markAssignmentsCompleted, getCompletedAssignments } =
                await import("../src/services/calendarStore.js");
            markAssignmentsCompleted(userId, assignmentIds);

            const completed = getCompletedAssignments(userId);
            expect(completed).to.include("assignment-1");
            expect(completed).to.include("assignment-2");
        });

        it("should not store completed assignments encrypted", async function () {
            const userId = "123456789";
            const assignmentIds = ["assignment-1"];

            const { markAssignmentsCompleted } = await import(
                "../src/services/calendarStore.js"
            );
            markAssignmentsCompleted(userId, assignmentIds);

            const { COMPLETED_FILE } = getTestFiles();
            if (fs.existsSync(COMPLETED_FILE)) {
                const rawData = JSON.parse(
                    fs.readFileSync(COMPLETED_FILE, "utf8")
                );
                expect(rawData[userId]).to.be.an("object");
                expect(Object.keys(rawData[userId])).to.include("assignment-1");
            }
        });

        it("should record when each assignment was flagged done", async function () {
            const userId = "123456789";

            const { markAssignmentsCompleted, getCompletedAssignmentTimes } =
                await import("../src/services/calendarStore.js");
            markAssignmentsCompleted(userId, ["assignment-1"], 1000);
            markAssignmentsCompleted(userId, ["assignment-2"], 2000);

            expect(getCompletedAssignmentTimes(userId)).to.deep.equal({
                "assignment-1": 1000,
                "assignment-2": 2000
            });
        });

        it("should keep the original flag time when re-marking an assignment",
            async function () {
                const userId = "123456789";

                const { markAssignmentsCompleted, getCompletedAssignmentTimes } =
                    await import("../src/services/calendarStore.js");
                markAssignmentsCompleted(userId, ["assignment-1"], 1000);
                markAssignmentsCompleted(userId, ["assignment-1"], 5000);

                expect(getCompletedAssignmentTimes(userId)).to.deep.equal({
                    "assignment-1": 1000
                });
            }
        );

        it("should read legacy array records without flag times", async function () {
            const userId = "123456789";
            const { COMPLETED_FILE } = getTestFiles();
            fs.writeFileSync(
                COMPLETED_FILE,
                JSON.stringify({ [userId]: ["legacy-1", "legacy-2"] })
            );

            const {
                markAssignmentsCompleted,
                getCompletedAssignments,
                getCompletedAssignmentTimes
            } = await import("../src/services/calendarStore.js");

            expect(getCompletedAssignments(userId))
                .to.have.members(["legacy-1", "legacy-2"]);
            expect(getCompletedAssignmentTimes(userId)).to.deep.equal({
                "legacy-1": 0,
                "legacy-2": 0
            });

            markAssignmentsCompleted(userId, ["assignment-3"], 3000);

            expect(getCompletedAssignmentTimes(userId)).to.deep.equal({
                "legacy-1": 0,
                "legacy-2": 0,
                "assignment-3": 3000
            });
        });

        it("should append to existing completed assignments", async function () {
            const userId = "123456789";

            const { markAssignmentsCompleted, getCompletedAssignments } =
                await import("../src/services/calendarStore.js");
            markAssignmentsCompleted(userId, ["assignment-1"]);
            markAssignmentsCompleted(userId, ["assignment-2"]);

            const completed = getCompletedAssignments(userId);
            expect(completed).to.include("assignment-1");
            expect(completed).to.include("assignment-2");
        });

        it("should not duplicate assignment IDs", async function () {
            const userId = "123456789";

            const { markAssignmentsCompleted, getCompletedAssignments } =
                await import("../src/services/calendarStore.js");
            markAssignmentsCompleted(userId, ["assignment-1", "assignment-1"]);

            const completed = getCompletedAssignments(userId);
            const count = completed.filter((id) => id === "assignment-1")
                .length;
            expect(count).to.equal(1);
        });

        it("should handle multiple users independently", async function () {
            const user1 = "user1";
            const user2 = "user2";

            const { markAssignmentsCompleted, getCompletedAssignments } =
                await import("../src/services/calendarStore.js");
            markAssignmentsCompleted(user1, ["assignment-1"]);
            markAssignmentsCompleted(user2, ["assignment-2"]);

            expect(getCompletedAssignments(user1)).to.include("assignment-1");
            expect(getCompletedAssignments(user1)).to.not.include(
                "assignment-2"
            );
            expect(getCompletedAssignments(user2)).to.include("assignment-2");
            expect(getCompletedAssignments(user2)).to.not.include(
                "assignment-1"
            );
        });
    });

    describe("removeCompletedAssignments", function () {
        it("should remove all completed assignments for a user", async function () {
            const userId = "123456789";

            const {
                markAssignmentsCompleted,
                removeCompletedAssignments,
                getCompletedAssignments,
            } = await import("../src/services/calendarStore.js");
            markAssignmentsCompleted(userId, ["assignment-1"]);
            const removed = removeCompletedAssignments(userId);

            expect(removed).to.be.true;
            expect(getCompletedAssignments(userId)).to.be.empty;
        });

        it("should return false when removing non-existent user", async function () {
            const { removeCompletedAssignments } = await import(
                "../src/services/calendarStore.js"
            );
            const result = removeCompletedAssignments("non-existent-user");

            expect(result).to.be.false;
        });
    });

    describe("getConnectedUserIds", function () {
        it("should return empty array when no calendars are saved", async function () {
            const { CALENDAR_FILE } = getTestFiles();
            if (fs.existsSync(CALENDAR_FILE)) {
                fs.unlinkSync(CALENDAR_FILE);
            }

            const { getConnectedUserIds } = await import(
                "../src/services/calendarStore.js"
            );
            const ids = getConnectedUserIds();

            expect(ids).to.be.an("array").that.is.empty;
        });

        it("should return all user IDs with saved calendars", async function () {
            const user1 = "connected-user1";
            const user2 = "connected-user2";
            const url = "https://canvas.uw.edu/feeds/calendars/user_test.ics";

            const { saveCalendar, getConnectedUserIds } = await import(
                "../src/services/calendarStore.js"
            );
            saveCalendar(user1, url);
            saveCalendar(user2, url);

            const ids = getConnectedUserIds();
            expect(ids).to.include(user1);
            expect(ids).to.include(user2);
            expect(ids).to.have.lengthOf(2);
        });

        it("should not include users with only schedules", async function () {
            const calendarUser = "calendar-only-user";
            const scheduleUser = "schedule-only-user";
            const url = "https://canvas.uw.edu/feeds/calendars/user_test.ics";

            const { saveCalendar, saveSchedule, getConnectedUserIds } =
                await import("../src/services/calendarStore.js");
            saveCalendar(calendarUser, url);
            saveSchedule(scheduleUser, { courses: [] });

            const ids = getConnectedUserIds();
            expect(ids).to.include(calendarUser);
            expect(ids).to.not.include(scheduleUser);
        });
    });

    describe("Error handling and edge cases", function () {
        it("should handle missing CALENDAR_ENCRYPTION_KEY", async function () {
            delete process.env.CALENDAR_ENCRYPTION_KEY;

            const { saveCalendar } = await import(
                "../src/services/calendarStore.js"
            );

            expect(() =>
                saveCalendar("123456789", "https://canvas.uw.edu/feeds/calendars/user_test.ics")
            ).to.throw("Invalid CALENDAR_ENCRYPTION_KEY");
        });

        it("should handle invalid CALENDAR_ENCRYPTION_KEY format", async function () {
            process.env.CALENDAR_ENCRYPTION_KEY = "invalid-key";

            const { saveCalendar } = await import(
                "../src/services/calendarStore.js"
            );

            expect(() =>
                saveCalendar("123456789", "https://canvas.uw.edu/feeds/calendars/user_test.ics")
            ).to.throw("Invalid CALENDAR_ENCRYPTION_KEY");
        });

        it("should handle corrupted calendar data gracefully", async function () {
            const userId = "123456789";

            const { CALENDAR_FILE } = getTestFiles();
            fs.writeFileSync(CALENDAR_FILE, '{"invalid":"data"}', {
                mode: 0o600,
            });

            const { getCalendar } = await import(
                "../src/services/calendarStore.js"
            );

            expect(getCalendar(userId)).to.be.null;
        });

        it("should handle empty database files", async function () {
            const { getCalendar } = await import(
                "../src/services/calendarStore.js"
            );

            const result = getCalendar("any-user");
            expect(result).to.be.null;
        });

        it("should throw when saving with invalid userId", async function () {
            const url = "https://canvas.uw.edu/feeds/calendars/user_test.ics";

            const { saveCalendar } = await import(
                "../src/services/calendarStore.js"
            );

            expect(() => saveCalendar("", url)).to.throw("userId is required");
        });

        it("should handle numeric user IDs correctly", async function () {
            const userId = 123456789;
            const url = "https://canvas.uw.edu/feeds/calendars/user_test.ics";

            const { saveCalendar, getCalendar } = await import(
                "../src/services/calendarStore.js"
            );
            saveCalendar(userId.toString(), url);

            const retrieved = getCalendar(userId.toString());
            expect(retrieved).to.equal(url);
        });

        it("should properly isolate test data", async function () {
            const productionFile = path.resolve("data/calendar-links.json");
            const { CALENDAR_FILE } = getTestFiles();

            expect(productionFile).to.not.equal(CALENDAR_FILE);

            const userId = "test-user";
            const url = "https://canvas.uw.edu/feeds/calendars/user_test.ics";

            const { saveCalendar } = await import(
                "../src/services/calendarStore.js"
            );
            saveCalendar(userId, url);

            if (fs.existsSync(CALENDAR_FILE)) {
                const testData = JSON.parse(fs.readFileSync(CALENDAR_FILE, "utf8"));
                expect(testData[userId]).to.exist;
            }
        });
    });

    describe("Data persistence and atomicity", function () {
        it("should not lose data on rapid successive writes", async function () {
            const userId = "123456789";
            const urls = Array.from({ length: 5 }, (_, i) =>
                `https://canvas.uw.edu/feeds/calendars/user_${i}.ics`
            );

            const { saveCalendar, getCalendar } = await import(
                "../src/services/calendarStore.js"
            );

            for (const url of urls) {
                saveCalendar(userId, url);
            }

            const retrieved = getCalendar(userId);
            expect(retrieved).to.equal(urls[urls.length - 1]);
        });

        it("should not leave temp files in case of errors", async function () {
            setupTestEnvironment();

            const { CALENDAR_FILE, SCHEDULE_FILE, COMPLETED_FILE } = getTestFiles();
            const tempFiles = [
                `${CALENDAR_FILE}.tmp`,
                `${SCHEDULE_FILE}.tmp`,
                `${COMPLETED_FILE}.tmp`,
            ];

            const { saveCalendar } = await import(
                "../src/services/calendarStore.js"
            );
            saveCalendar("123", "https://canvas.uw.edu/feeds/calendars/user_test.ics");

            for (const tempFile of tempFiles) {
                if (fs.existsSync(tempFile)) {
                    expect.fail(`Temp file should not exist: ${tempFile}`);
                }
            }
        });

        it("should maintain data integrity across all three storage files",
            async function () {
                const userId = "123456789";
                const url = "https://canvas.uw.edu/feeds/calendars/user_test.ics";
                const schedule = { courses: [] };
                const assignments = ["assignment-1"];

                const {
                    saveCalendar,
                    saveSchedule,
                    markAssignmentsCompleted,
                    getCalendar,
                    getSchedule,
                    getCompletedAssignments,
                } = await import("../src/services/calendarStore.js");

                saveCalendar(userId, url);
                saveSchedule(userId, schedule);
                markAssignmentsCompleted(userId, assignments);

                expect(getCalendar(userId)).to.equal(url);
                expect(getSchedule(userId)).to.deep.equal(schedule);
                expect(getCompletedAssignments(userId)).to.include(
                    "assignment-1"
                );
            }
        );
    });
});
