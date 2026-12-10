# ntumods

Command-line client for [NTUMods](https://ntumods.com): look up Nanyang Technological University (NTU) modules, class indexes and exam timetables from a terminal, a script or an agent's shell. It calls the public [NTUMods MCP server](https://ntumods.com/developers/mcp), so it is free and read-only, needs no API key and has no dependencies (Node.js 18 or later).

```sh
npx ntumods --help                      # list the tools
npx ntumods module SC1003               # get_module
npx ntumods modules film --no-exam      # search_modules
npx ntumods indexes MH1810 --semester 2 # get_module_indexes
npx ntumods exam SC2001                 # get_exam
```

Each command is an MCP tool, named in full or by its last words. Options are the tool's arguments in kebab case (`--no-exam`); `ntumods <tool> --help` lists them. Text without an option fills the tool's main argument. Output is pretty-printed JSON. The exit code is 0 on success, 1 on a server or tool error, and 2 for bad usage. `NTUMODS_MCP_URL` points it at another server.

Cache what you fetch, and confirm anything that affects registration in STARS. NTUMods is not affiliated with NTU. MIT licence.
