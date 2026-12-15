import { sendAssignmentReminders } from "../services/reminderJob.js";
import { sendDailyPlanReminders } from "../services/dailyPlan.js";


/**
 * Schedule assignment reminders for 0:00 AM
 * using the bot machine's local timezone.
 */
function scheduleDailyReminders(client) {
  const now = new Date();
  const nextRun = new Date(now);

  // Set next run to 0:00 AM local time
  nextRun.setHours(0, 0, 0, 0);

  // If time has already passed, schedule tomorrow
  if (nextRun <= now) {
    nextRun.setDate(nextRun.getDate() + 1);
  }

  const delay = nextRun.getTime() - now.getTime();

  setTimeout(async () => {
    try {
      await sendAssignmentReminders(client)
    } catch (error) {
      console.error(
        "Assignment reminder job failed:",
        error
      );
    } finally {
      // Schedule the next day's 8 AM check
      scheduleDailyReminders(client);
    }
  }, delay);
}

const event = {
  name: "clientReady",
  once: true,

  async execute(client) {
    console.log(`
    ############################################################
    #  Logged in as ${client.user.username}!
    #  Serving ${client.guilds.cache.size} servers.
    #  Serving ${client.users.cache.size} users.
    ############################################################
    `);

    for (const guild of client.guilds.cache.values()) {
      const commands = [
        {
          name: "help",
          description: "Learn how to use Calendeers and its commands"
        },
        {
          name: "connect",
          description: "Connect your Canvas calendar and Register.UW class schedule"
        },
        {
          name: "schedule",
          description: "View your upcoming calendar events"
        },
        {
          name: "classes",
          description: "View all your classes, meeting days, times, and locations"
        },
        {
          name: "disconnect",
          description: "Remove your linked calendars"
        },
        {
          name: "ping",
          description: "Check whether Calendeers is online"
        },
                {
          name: "status",
          description: "Check your calendar connection status"
        },
        {
          name: "privacy",
          description: "Learn how your data is handled"
        },
        {
          name: "upcoming-assignments",
          description: "View upcoming Canvas assignments",
          options: [
              {
                  name: "number-of-days",
                  description: "Number of days to look ahead",
                  type: 4, //Discord option type 4 represents an integer
                  required: true,
                  min_value: 1,
                  max_value: 30
              },
              {
                  name: "course",
                  description: "Only show assignments for this course (e.g. CSS 360)",
                  type: 3, //Discord option type 3 represents a string
                  required: false,
                  max_length: 100
              },
              {
                  name: "output-format",
                  description: "Show assignments by class or in due-date order",
                  type: 3,
                  required: false,
                  choices: [
                      { name: "Soonest due first", value: "due-date" },
                      { name: "Separated by class", value: "by-class" }
                  ]
              }
          ]
        },
        {
          name: "daily-plan",
          description: "Plan today's assignments and a private reminder",
          options: [
            {
              name: "set", description: "Select assignments and a Pacific reminder time", type: 1,
              options: [{ name: "time", description: "Reminder time today in Pacific time (HH:MM)",
                type: 3, required: true, min_length: 5, max_length: 5 }]
            },
            { name: "view", description: "View your current plan and reminder status", type: 1 },
            { name: "clear", description: "Remove your plan and cancel its reminder", type: 1 }
          ]
        },
        {
          name: "missing",
          description: "View past-due Canvas assignments you haven't marked done",
          options: [
              {
                  name: "days",
                  description: "How many days back to check (default 14)",
                  type: 4, //Discord option type 4 represents an integer
                  required: false,
                  min_value: 1,
                  max_value: 120
              }
          ]
        },
        {
          name: "weekly-summary",
          description: "Reflect on your past week and preview your upcoming week of assignments"
        },

      ];

      // set() replaces the guild's full command list, removing any
      // stale commands left over from older versions of the bot.
      await guild.commands.set(commands);

      console.log(`Registered ${commands.map(command => `/${command.name}`).join(", ")} in ${guild.name}`);
    }
    // Start automatic daily assignment reminders
    scheduleDailyReminders(client);
    const checkDailyPlans = () => {
      sendDailyPlanReminders(client).catch(() => {
        console.error("Daily planner reminder job failed.");
      });
    };
    checkDailyPlans();
    setInterval(checkDailyPlans, 30 * 1000);
  },
};

export default event;