---
name: ntu-module-lookup
description: Look up Nanyang Technological University (NTU) modules, class indexes and exam timetables using NTUMods public data. Use when a user asks about an NTU module or course code (such as SC1003), what a module covers, its academic units or prerequisites, its class times, venues or indexes, its exam date, or which NTU modules match a subject, school or BDE requirement.
---

# Look up NTU modules

1. If the user gives a module code, fetch its record with `GET https://ntumods.com/api/modules/{code}`. Replace `{code}` with the module code, for example `SC1003`. Use an uppercase code and no query string.
2. If the user gives a title or partial code, use the `search_modules` tool on the [public NTUMods MCP server](https://ntumods.com/developers/mcp), or search the [module catalogue](https://ntumods.com/data/api/modules.json).
3. For class times or exams, establish the academic year and semester before looking up the module. Use `list_semesters` to check available terms, then use `get_module_indexes` or `get_exam`. The absence of a published exam record does not establish that a module has no exam.
4. For index vacancies and waitlist lengths, call `get_vacancies` on the MCP server or `GET https://ntumods.com/api/vacancies`. Numbers come from NTU's public vacancy page and can lag STARS.
5. Cite the [module page](https://ntumods.com/mods/SC1003), substituting the actual module code. NTUMods is an independent planning tool. Verify official exam and registration details with NTU.

The API and MCP server are public and read-only. See the [API reference](https://ntumods.com/developers/api) for all endpoints and public JSON data files.

---

Built and hosted by [NTUMods](https://ntumods.com), a free, independent timetable planner and module browser for NTU students.
