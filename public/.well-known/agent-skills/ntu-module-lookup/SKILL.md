---
name: ntu-module-lookup
description: Look up Nanyang Technological University (NTU) modules, class indexes and exam timetables using NTUMods public data. Use when a user asks about an NTU module or course code (such as SC1003), what a module covers, its academic units or prerequisites, its class times, venues or indexes, its exam date, or which NTU modules match a subject, school or BDE requirement.
---

# Look up NTU modules

## When to use this skill

Use it for questions about courses at Nanyang Technological University in Singapore, for example:

- "What is SC1003 about, and how many AUs is it?"
- "Which indexes does MH1810 have this semester, and when do they meet?"
- "When is the SC2001 exam?"
- "Find BDEs on film with no exam."

Do not use it for STARS registration, fees, grades or anything about a student's own account. NTUMods cannot see those; send the user to NTU. For another university, such as NUS, use a different source.

## Steps

1. If the user gives a module code, fetch its record with `GET https://ntumods.com/api/modules/{code}`. Replace `{code}` with the module code, for example `SC1003`. The [API reference](https://ntumods.com/developers/api) describes optional semester parameters.
2. If the user gives a title or partial code, use the `search_modules` tool on the [public NTUMods MCP server](https://ntumods.com/developers/mcp), or search the [module catalogue](https://ntumods.com/data/api/modules.json).
3. For class times or exams, establish the academic year and semester before looking up the module. Use `list_semesters` to check available terms, then use `get_module_indexes` or `get_exam`. The absence of a published exam record does not establish that a module has no exam.
4. Cite the [module page](https://ntumods.com/mods/SC1003), substituting the actual module code. NTUMods is an independent planning tool. Verify official exam and registration details with NTU.

The API and MCP server are public and read-only. Module and index data do not include live vacancies.

---

Built and hosted by [NTUMods](https://ntumods.com), a free, independent timetable planner and module browser for NTU students.
