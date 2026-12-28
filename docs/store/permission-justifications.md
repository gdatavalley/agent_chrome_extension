# Reasons for each permission

For the **Privacy** tab of the dashboard: one field per permission, 1,000
characters at most (`tests/store-texts.test.ts` checks the length, and that
the list matches the build). The release check fails if the build asks for
anything else, so change both together.

## Single purpose

```text
The extension has one purpose: it does repetitive tasks on web pages for the user, on the sites the user allows.

The user describes a task in their own words. An AI agent carries it out in the user's own browser, lists every step in the side panel, and asks for approval before actions that can't be undone, such as paying, sending or deleting. Saved automations, schedules and tables of collected items are ways to repeat a task and keep its result.
```

## debugger

The one reviewers look at hardest. Everything below is true of the code: the
commands used are in `src/agent/` and `src/collect/`, and all of them pass
through one place in `entrypoints/background.ts` (`cdp:exec`).

```text
The extension clicks, types and scrolls on web pages to do the task the user described. No other extension API can do this: many sites ignore clicks and keystrokes made by page scripts, and only this API gives the page's accessibility tree, which the agent works from.

It attaches only to the tab of a run the user started or scheduled, on sites the user has allowed. It detaches when the run ends, is stopped, or waits for an answer from the user. Chrome's debugging bar is visible the whole time, every action is listed in the side panel, and a Stop button and a shortcut end the run at once.

It is used to read the accessibility tree, find an element's position, send mouse and keyboard input, open an allowed address, check whether the page changed, and take a picture of the visible page when the text isn't enough. Card numbers, passwords and similar parts are covered before that picture is used. It is not used to read network traffic, cookies or other tabs.
```

## sidePanel

```text
The side panel shows the task while it runs: the list of steps, the Stop button, and the questions the user has to answer, such as approving a payment or a message before it is sent. It stays beside the page, so the user can watch both.
```

## storage

```text
Session storage keeps which run the side panel is showing, so the panel opens on the right one. Nothing else is kept there, and it is cleared when Chrome closes.
```

## unlimitedStorage

```text
Automations, the full list of steps of every run, and the tables the user chose to collect (with small image previews) are kept in the extension's own database on the user's computer. Over time they can pass the default quota, and Chrome could then delete them without warning. The user can view, export and delete all of it in the extension.
```

## offscreen

```text
A task can take several minutes, and Chrome stops an idle service worker after about 30 seconds. The offscreen document runs the task from start to finish. It opens when a run starts, and it shows nothing.
```

## alarms

```text
The user can schedule an automation, for example every Monday at 09:00. An alarm starts it at that time. A second alarm lets go of a tab when a request for approval has waited three minutes without an answer.
```

## notifications

```text
A notification tells the user when a run needs them and they may be looking elsewhere: a scheduled run waits for an approval, could not start, stopped early or was missed because Chrome was closed, or a run lost its tab. They are never used for marketing.
```

## Host permission (`https://*/*`, optional)

```text
The user decides which sites the agent works on, and it can be any site, so the list can't be known in advance. That is why the permission is optional: nothing is granted when the extension is installed. When the user points a task at a site, Chrome asks about that one site. The user can take the access back at any time in the extension's settings or in Chrome.

A user who brings their own API key is also asked for the address of the provider they chose, because the extension calls it directly.
```

## Remote code

Answer: **No, I am not using remote code.** All JavaScript is in the package.
What the server sends is data (the model's answers as JSON, the account's
balance, the model settings), and it is never run as code.
