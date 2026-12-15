[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://github.com/codespaces/new?hide_repo_select=true&ref=main&repo=542440024)

# Javascript Discord To-Do Reminder with GitHub Codespaces

Have your personal assistant in your discord server to remind what assignments need to be complited and customize the bot based on your own work pace!

This bot is currently under development, should be released by end of 2026. Stay tune!

## Calendar commands

- `/connect` links your Canvas calendar feed URL and uploads your Register.UW class schedule `.ics`. Run it again to replace either one.
- `/classes` privately shows all classes from your saved Register.UW schedule, with meeting days, times, locations, and the number of unique classes.
- `/schedule` shows upcoming calendar events, including assignments.
- `/disconnect` removes your linked Canvas feed, class schedule, and saved assignment completion marks.
- `/upcoming-assignments number-of-days:<1-30> [course:<name>] [output-format:<due-date|by-class>]` shows Canvas assignments and quizzes due within the specified number of days. `due-date` (default) lists all assignments from soonest to latest; `by-class` separates them by Canvas course, with undetermined courses under Other / Unassigned. You can combine either format with the optional course filter. Class meetings and other calendar events are excluded; `/schedule` still shows all upcoming Canvas events.
- `/missing [days]` privately lists Canvas assignments that are past due (in the last 14 days by default, up to 120) with a link and how late each one is. Canvas calendar feeds don't include submission status, so use the menu under the list to mark assignments you've already turned in as done and they won't show up again.
- `/weekly-summary` privately shows a reflection of your week: the assignments you marked done during the past 7 days, anything due last week that still isn't marked done, and what's due in the upcoming 7 days.

## Other commands

- `/ping` checks whether Calendeers is online.
- `/help` explains all commands and how to get started.
- `/status` privately shows whether your Canvas feed and class schedule are connected.
- `/privacy` privately explains how user data is stored, used, and removed.

## Automatic features

- Calendeers posts assignment reminders in the configured channel for connected users when work is due in 1 or 3 days; work marked done is excluded.
- When a member joins, Calendeers posts a welcome message if a welcome channel is configured.

## Setup

Copy `.env-sample` to `.env` and fill in:

- `TOKEN` — your Discord bot token.
- `CALENDAR_ENCRYPTION_KEY` — 64 hex characters used to encrypt saved calendar links. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

Then run `npm install` and `npm start`. Run the tests with `npm test`.