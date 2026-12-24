---
title: "How to Use ChatGPT and Claude to Plan Your NTU Degree"
shortTitle: "Plan with ChatGPT & Claude"
description: "Connect ChatGPT or Claude to current NTU data. Worked examples for timetables, BDEs, FGO (S/U), CGPA targets and AU left, with prompts to copy."
summary: "ChatGPT and Claude often answer from old NTU data. Connect them to this semester's."
date: "2026-12-23"
updated: "2026-12-24"
author: "NTUMods"
category: "Module Planning"
tags: ["ntu chatgpt", "ntu claude", "ntu ai assistant", "ntu module planning ai", "ntu timetable ai", "ntu timetable generator", "ntu fgo calculator", "ntu mcp"]
related: ["ntu-fgo-su-option-guide", "ntu-timetable-planner-guide", "ntu-honours-classification-cgpa-guide"]
---

# How to Use ChatGPT and Claude to Plan Your NTU Degree

ChatGPT and Claude can help you plan modules at Nanyang Technological University (NTU), but on their own they often answer from old data. This guide shows how to connect them to current NTU data, what to ask, and what the answers look like.

> **Quick summary:** Add the free NTUMods connector to [Claude or ChatGPT](/developers/mcp). Your assistant can then search modules, build clash-free timetables, choose modules for FGO (S/U), work out CGPA targets and count the AU you have left. There is no sign-in. It cannot see your saved plans or register modules for you.

The examples use AY2026-27 Semester 2 data from 23 December 2026. Your results will change as NTU updates its classes.

## Why connect your assistant first

An assistant with no connection has two sources: what it learned in training, and whatever a web search finds. Both can be out of date.

| Question | Without a connection | With NTUMods connected |
|---|---|---|
| When is the exam? | May give an earlier semester's date | Reads this semester's exam timetable |
| Which indexes fit together? | Cannot check every combination | Checks the actual class times for clashes |
| Are there vacancies? | Cannot know | Reads NTU's latest published numbers |
| Which modules should I S/U? | May use the old S/U quota | Applies the FGO quota and the 12 AU cap |

## Step 1: Connect NTUMods

**Claude**

1. Open the [MCP server page](/developers/mcp) and choose **Add to Claude**.
2. Connect NTUMods from the listing.
3. Start a chat, click **+**, open **Connectors** and check that NTUMods is on.

**ChatGPT**

1. Open the [MCP server page](/developers/mcp) and choose **Add to ChatGPT**.
2. Connect NTUMods from the listing.
3. Start a new chat and turn NTUMods on.

If your plan does not show the listing, you may still be able to add it by hand. See the steps for [Claude](/developers/mcp/claude-desktop), [ChatGPT and Codex](/developers/mcp/chatgpt-codex) or [other assistants](/developers/mcp/others).

**Do not want to connect it?**

The [timetable planner](/timetable), [module browser](/mods) and [degree tools](/tools) each have a ready-made prompt that opens in Claude or ChatGPT. If NTUMods is not connected, the prompt tells your assistant to read our public pages instead. This has limits:

- Your assistant must be able to open web pages.
- It works out clashes, CGPA and FGO itself, so check its answers on NTUMods.

## Step 2: Check that it works

Start a new chat and ask:

> Use NTUMods to tell me when the SC2001 exam is.

For Semester 2, the answer should be **27 April 2027, 9.00 am to 11.00 am**. If your assistant gives no source, or says it searched the web, NTUMods is not turned on for that chat.

## Step 3: Ask about your own plans

### Find a BDE

> Use NTUMods to find 3 AU BDEs this semester with no exam and no prerequisites. I am interested in AI.

There are 255 BDEs that match before you add a topic, and 6 once you add AI. They include Explorations in A.I. Generated Art (DM2012) and Artificial Intelligence & New Technology Law (CS0888).

"No exam" means the module is not in NTU's exam timetable. It can still have tests or projects, so read the module page before you choose. To browse instead, see [BDEs with no exam](/bde/no-exam).

### Build a timetable

> Use NTUMods to fit SC2002, SC2005, SC2008 and HP1000 together. I want no classes on Friday. Give me the link to the best option.

There are 85 different clash-free timetables for these four modules, and 8 of them keep Friday free. This is one:

| Module | Index | Classes |
|---|---|---|
| SC2002 | 10204 | Mon 17:30, Wed 08:30 (even weeks), Thu 11:30 |
| SC2005 | 10253 | Mon 16:30, Tue 10:30 (odd weeks), Wed 14:30, Thu 14:30 |
| SC2008 | 10281 | Mon 11:30, Wed 12:30 (even weeks), Wed 15:30, Thu 13:30 |
| HP1000 | 19701 | Mon 13:30, Tue 12:30 |

[Open this timetable in NTUMods](/share?SC2002=10204&SC2005=10253&SC2008=10281&HP1000=19701), then copy it into your own plan.

Now add "and nothing before 9:30". No timetable fits. SC2002 has only one index this semester, and its Wednesday lab starts at 08:30. Leave SC2002 out and 16 timetables fit. That is a useful answer too: you know what to give up before STARS opens.

Follow up with:

- "Do any of these indexes have vacancies?" The timetable tool does not check them, so ask separately.
- "Keep SC2005 on index 10253 and show me other options for the rest."

### Catch an exam clash early

> Can I take SC1005 and MH1810 together this semester?

Their classes fit together, but their exams do not. Both are on **5 May 2027 at 1.00 pm**. Changing index does not help, because every index of a module sits the same exam.

### Choose modules for FGO (S/U)

> Use NTUMods to choose which modules I should FGO. My quota is 24 AU and I have used none.
> A: 4 AU, B+, Core. B: 3 AU, C, Core. C: 3 AU, D+, Core. D: 4 AU, A, Core. E: 3 AU, B, Core. F: 3 AU, C+, BDE. G: 3 AU, A-, BDE. H: 4 AU, C+, Core.

The answer is **B, C, F and H**, which takes CGPA from **3.26 to 4.29**. The [FGO guide](/articles/ntu-fgo-su-option-guide) explains why module E misses out.

Three details change the result, so always include them:

- Your quota, 21 or 24 AU, and any FGO you have already used.
- Whether each module is a BDE. Core, ICC and MPE share a 12 AU cap.
- Any module that cannot use FGO, such as a Final Year Project or internship.

### Set a CGPA target

> My CGPA is 3.80 with 60 letter-graded AU done and 60 left. What do I need for each honours class?

| Class | Average needed over the next 60 AU |
|---|---|
| Highest Distinction (4.50) | Out of reach |
| Distinction (4.00) | 4.20, so an A- average is enough |
| Merit (3.50) | 3.20, so a B average is enough |
| Honours (3.00) | 2.20, so a C+ average is enough |

Then ask "What if I average an A-?" The answer is a CGPA of 4.15, which is Distinction. Count only letter-graded AU, and leave out modules graded Pass.

### See what is left to graduate

> I am in Computer Science (PI), single major. I have done 40 AU of Core, 0 of Major PE, 10 of ICC and 6 of BDE. What is left?

| Category | Required | Done | Left |
|---|---|---|---|
| Core | 46 | 40 | 6 |
| Major PE | 35 | 0 | 35 |
| ICC | 34 | 10 | 24 |
| BDE | 20 | 6 | 14 |
| **Total** | **135** | **56** | **79** |

These are the requirements for the AY2026-27 intake. If you joined earlier, take the required AU from your [Degree Audit](/articles/ntu-degree-audit-guide) instead.

### Compare two degrees

> Compare the AU for single major Computer Science (PI) and Computer Engineering (PI).

| | Computer Science | Computer Engineering |
|---|---|---|
| Core | 46 | 64 |
| Major PE | 35 | 18 |
| ICC | 34 | 34 |
| BDE | 20 | 20 |
| Total | 135 | 136 |

The totals are almost the same, but Computer Science gives you more choice through Major PEs. Both have enough BDE room for a 15 AU minor.

### Check the calendar

> When is recess week, and which public holidays fall on class days this semester?

In Semester 2, recess is 1 to 5 March 2027. Your assistant can also tell you the current teaching week and when classes end early, such as the eve of Chinese New Year.

## Plan a whole semester in one chat

Ask in this order, because each answer feeds the next:

1. **What do I still need?** Give your programme and the AU you have done.
2. **Which modules fill that gap?** Give your interests, AU and any limits, such as no exam.
3. **Can I take them?** Ask for the prerequisites, and list what you have passed.
4. **Do they fit together?** Ask for a timetable and check for exam clashes.
5. **What is my backup?** Ask for a second option with different indexes, then check vacancies.

To start, copy this and fill in the brackets:

> Use NTUMods for this whole chat, and tell me when you are not using it.
> I am a Year [2] student in [Computer Science (PI)], from the [AY2026-27] intake.
> I have done [40] AU of Core, [0] of Major PE, [10] of ICC and [6] of BDE.
> This semester I must take [SC2002, SC2005 and SC2008].
> I also want one 3 AU BDE about [psychology], with no exam if possible.
> I prefer [no Friday classes] and [no classes after 6:30 pm].
> Suggest a plan, show any exam clashes, and give me the NTUMods link.

## How to get better answers

- **Say "use NTUMods".** An assistant decides for itself when to use a connection, and naming it helps.
- **Use module codes.** "SC2002" is clear. "The OOP module" makes it guess.
- **Name the semester** if you do not mean the latest one.
- **Separate must-haves from preferences.** "I cannot do Fridays" and "I would like Fridays free" get different answers.
- **Ask for the link or source.** If there is none, the answer may not come from NTUMods.

## What it cannot do

- **Register modules.** Only STARS can do that. NTUMods is read-only.
- **See your saved plans, transcript or STARS account.** Tell it what it needs, or use the [timetable planner](/timetable).
- **Give exam venues or seat numbers.** NTU publishes those separately.
- **Predict whether you will get a place.** Vacancy numbers can lag STARS. See [NTU index vacancies](/articles/ntu-index-vacancies).
- **Judge whether a module is easy or a professor is good.** NTUMods has no reviews or grade data, so treat such answers as opinion.

## Keep your details private

- Leave out your name, matriculation number and transcript file. The grade tools only need AU, grades and whether a module is a BDE.
- What you type goes to your assistant's provider, under its own privacy policy.
- NTUMods uses the values it is sent to work out the answer, and does not log or store them. See the [privacy policy](/privacy).
- To keep grades on your own device, use the [FGO Optimiser](/tools/fgo-optimiser), [CGPA Planner](/tools/cgpa-planner) or [Degree Audit Checker](/tools/degree-audit). They read your PDF in your browser.

## If an answer looks wrong

1. Ask "Did you use NTUMods for that, and for which semester?"
2. Check that NTUMods is turned on, then start a new chat.
3. Compare the answer with the module page on NTUMods.
4. Confirm it with NTU before you act: STARS for registration, your Degree Audit for graduation and the FGO portal for FGO. FGO declarations cannot be undone.

For setup problems, see [troubleshooting](/developers/mcp/troubleshooting).

## Frequently asked questions

### Can ChatGPT make my NTU timetable?

Yes, with NTUMods connected. Give it your module codes and preferences, and it returns clash-free options with a link to open each one. It cannot register them, so you still enter the indexes in STARS yourself.

### Can ChatGPT or Claude register my modules in STARS?

No. NTUMods is read-only and has no access to STARS or your NTU account. Never give an assistant your NTU password.

### Can I just upload my transcript to ChatGPT?

You can, but it contains your name and matriculation number, and the assistant may misread the table. Typing the AU and grades is safer. You can also upload the PDF to the [FGO Optimiser](/tools/fgo-optimiser), which reads it in your browser and never uploads it.

### Does it work with Gemini?

Only where Gemini lets you add a custom MCP server. Google's [help page](https://support.google.com/gemini/answer/17209137) says who can use this. Otherwise, use the [NTUMods tools](/tools) directly.

### Is it free?

NTUMods is free and needs no account. Your assistant may limit connectors on some plans.

### Is NTUMods run by NTU?

No. NTUMods is an independent student tool and is not affiliated with NTU.

## Related

- [NTU FGO (S/U Option): What It Is and How It Works](/articles/ntu-fgo-su-option-guide)
- [NTU Timetable Planner: How to Build Your Semester Schedule](/articles/ntu-timetable-planner-guide)
- [NTU Grading System: Grade Scale, CGPA and Honours Classes](/articles/ntu-honours-classification-cgpa-guide)
- [NTU Degree Audit: How to Check Your Graduation Requirements](/articles/ntu-degree-audit-guide)
- [How to Plan Your Modules](/articles/how-to-plan-for-modules)
