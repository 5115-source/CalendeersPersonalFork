import fs from "node:fs";
import path from "node:path"
import {
    randomBytes,
    createCipheriv,
    createDecipheriv,
} from "node:crypto";

function getDataDir() {
    if (process.env.CALENDAR_DATA_DIR) {
        return process.env.CALENDAR_DATA_DIR;
    }
    return "data";
}

const FILE = () => path.resolve(getDataDir(), "calendar-links.json");
const SCHEDULE_FILE = () => path.resolve(getDataDir(), "class-schedules.json");
const COMPLETED_FILE = () => path.resolve(getDataDir(), "completed-assignments.json");
const DAILY_PLAN_FILE = () => path.resolve(getDataDir(), "daily-plans.json");

function getKey() {
    const hex = process.env.CALENDAR_ENCRYPTION_KEY || "";

    if (!/^[a-f0-9]{64}$/i.test(hex)) {
        throw new Error("Invalid CALENDAR_ENCRYPTION_KEY");
    }
    return Buffer.from(hex, "hex");
}

function readDatabase(file) {
    if (!fs.existsSync(file)) return {};
    return JSON.parse(fs.readFileSync(file, "utf8"));
}

function saveDatabase(file, data) {
    fs.mkdirSync(path.dirname(file), {
        recursive: true,
        mode: 0o700
    });

    fs.writeFileSync(
        `${file}.tmp`,
        JSON.stringify(data),
        { mode: 0o600 }
    );

    fs.renameSync(`${file}.tmp`, file);
}

function encrypt(value) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", getKey(), iv);

    const encrypted = Buffer.concat([
        cipher.update(value, "utf8"),
        cipher.final()
    ]);

    return {
        iv: iv.toString("hex"),
        tag: cipher.getAuthTag().toString("hex"),
        value: encrypted.toString("hex")
    };
}

function decrypt(record) {
    const decipher = createDecipheriv(
        "aes-256-gcm",
        getKey(),
        Buffer.from(record.iv, "hex")
    );

    decipher.setAuthTag(Buffer.from(record.tag, "hex"));

    return Buffer.concat([
        decipher.update(Buffer.from(record.value, "hex")),
        decipher.final()
    ]).toString("utf8");
}

export function saveCalendar(userId, url) {
    if (!userId) throw new Error("userId is required");
    if (!url) throw new Error("url is required");

    const database = readDatabase(FILE());
    database[userId] = encrypt(url);
    saveDatabase(FILE(), database);
}

export function getCalendar(userId) {
    if (!userId) return null;

    const record = readDatabase(FILE())[userId];
    if (!record) return null;

    try {
        return decrypt(record);
    } catch {
        return null;
    }
}

export function removeCalendar(userId) {
    return removeRecord(FILE(), userId);
}

export function saveSchedule(userId, schedule) {
    if (!userId) throw new Error("userId is required");
    if (!schedule) throw new Error("schedule is required");

    const database = readDatabase(SCHEDULE_FILE());
    database[userId] = encrypt(JSON.stringify(schedule));
    saveDatabase(SCHEDULE_FILE(), database);
}

export function getSchedule(userId) {
    if (!userId) return null;

    const record = readDatabase(SCHEDULE_FILE())[userId];
    if (!record) return null;

    try {
        return JSON.parse(decrypt(record));
    } catch {
        return null;
    }
}

export function removeSchedule(userId) {
    return removeRecord(SCHEDULE_FILE(), userId);
}

// Completion records map assignment IDs to the timestamp they were
// flagged done. Older versions stored a plain array of IDs; those
// entries keep a timestamp of 0 ("flagged at an unknown time").
function normalizeCompleted(record) {
    if (Array.isArray(record)) {
        return Object.fromEntries(record.map(id => [String(id), 0]));
    }

    if (record && typeof record === "object") {
        return Object.fromEntries(
            Object.entries(record).map(([id, flaggedAt]) =>
                [id, Number.isFinite(flaggedAt) ? flaggedAt : 0])
        );
    }

    return {};
}

export function getCompletedAssignments(userId) {
    return Object.keys(getCompletedAssignmentTimes(userId));
}

export function getCompletedAssignmentTimes(userId) {
    if (!userId) return {};

    return normalizeCompleted(readDatabase(COMPLETED_FILE())[userId]);
}

export function markAssignmentsCompleted(userId, assignmentIds, flaggedAt = Date.now()) {
    if (!userId) throw new Error("userId is required");
    if (!Array.isArray(assignmentIds)) throw new Error("assignmentIds must be an array");

    const database = readDatabase(COMPLETED_FILE());
    const completed = normalizeCompleted(database[userId]);

    for (const id of assignmentIds) {
        // Keep the original flag time if an assignment is re-marked.
        if (!Object.hasOwn(completed, id)) completed[String(id)] = flaggedAt;
    }

    database[userId] = completed;
    saveDatabase(COMPLETED_FILE(), database);
}

export function removeCompletedAssignments(userId) {
    return removeRecord(COMPLETED_FILE(), userId);
}

function removeRecord(file, userId) {
    const database = readDatabase(file);
    const existed = Object.hasOwn(database, userId);

    if (existed) {
        delete database[userId];
        saveDatabase(file, database);
    }

    return existed;
}

export function getConnectedUserIds() {
    const database = readDatabase(FILE());
    return Object.keys(database);
}

export function saveDailyPlan(userId, plan) {
    if (!userId || !plan) throw new Error("userId and plan are required");
    const database = readDatabase(DAILY_PLAN_FILE());
    database[userId] = encrypt(JSON.stringify(plan));
    saveDatabase(DAILY_PLAN_FILE(), database);
}

export function getDailyPlan(userId) {
    if (!userId) return null;
    const record = readDatabase(DAILY_PLAN_FILE())[userId];
    if (!record) return null;
    try {
        return JSON.parse(decrypt(record));
    } catch {
        throw new Error("Unable to read saved daily plan");
    }
}

export function removeDailyPlan(userId) {
    return removeRecord(DAILY_PLAN_FILE(), userId);
}

export function getDailyPlanUserIds() {
    return Object.keys(readDatabase(DAILY_PLAN_FILE()));
}
