# ntumods

Command-line client for [NTUMods](https://ntumods.com): look up Nanyang Technological University (NTU) modules, class indexes and exam timetables from a terminal, a script or an AI agent's shell.

It calls the public [NTUMods MCP server](https://ntumods.com/developers/mcp). It is free and read-only, needs no API key or sign-up, and has no dependencies. It needs Node.js 18.3 or later.

```sh
npx ntumods search "data structures" --limit 5
npx ntumods module SC1003
npx ntumods indexes MH1810 --year 2026 --semester 2
npx ntumods exam SC2001
```

## Commands

| Command                   | MCP tool             | What it returns                                                         |
| ------------------------- | -------------------- | ----------------------------------------------------------------------- |
| `semesters`               | `list_semesters`     | Every semester with data, newest first                                  |
| `search [query]`          | `search_modules`     | Modules matching text and filters                                       |
| `module <code>`           | `get_module`         | Title, AU, school, prerequisites and description                        |
| `indexes <code>`          | `get_module_indexes` | Class indexes with days, times and venues                               |
| `vacancies <code>`        | `get_vacancies`      | Vacancies and waitlists, when NTU publishes them                        |
| `exam <code>`             | `get_exam`           | Exam date, time and duration                                            |
| `exams [query]`           | `list_exams`         | Exams in a semester, by module text or date                             |
| `tools`                   |                      | The tools the server offers                                             |
| `call <tool> [json-args]` | any                  | Calls a tool by name, for example `call get_module '{"code":"SC1003"}'` |

`search` takes `--school`, `--category`, `--level`, `--au`, `--topic`, `--no-exam`, `--no-prerequisites`, `--pass-fail`, `--all-semesters` and `--limit`. `indexes`, `exam` and `exams` take `--year` and `--semester` (`1`, `2`, `S` or `T`). Run `ntumods <command> --help` for one command's usage.

Output is the tool's JSON, pretty-printed, so it pipes into `jq`. `--raw` prints it as the server sent it. The exit code is 0 on success, 1 when the server or tool reports an error (an unknown module, a rate limit), and 2 for bad usage.

`--endpoint <url>` or the `NTUMODS_MCP_URL` environment variable points it at another server, such as a local `pnpm dev`.

## Use it well

Course data changes a few times a semester, so cache what you fetch. For bulk work, download the [open data files](https://ntumods.com/developers/api) instead of looping over modules. The data can be late or wrong: confirm anything that affects registration in STARS. NTUMods is not affiliated with NTU.

## Develop

The source is in [`packages/cli`](https://github.com/Dallas-Ng/ntu-mods/tree/main/packages/cli) of the NTUMods repository, with tests in `tests/cli`. To publish a new version, bump `version` in both `package.json` and `src/index.mjs`, then run `npm publish` from `packages/cli`.

MIT licence.
