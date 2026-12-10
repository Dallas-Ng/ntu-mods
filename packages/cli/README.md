# ntumods

Look up Nanyang Technological University (NTU) modules, class indexes and exams from a terminal or script, through the free, read-only [NTUMods MCP server](https://ntumods.com/developers/mcp). No API key, no dependencies, Node.js 18 or later.

```sh
npx ntumods --help                  # list the tools
npx ntumods module SC1003           # get_module
npx ntumods modules film --no-exam  # search_modules
npx ntumods indexes MH1810          # get_module_indexes
```

A command is an MCP tool, named in full or by its last words. Options are the tool's arguments in kebab case, and other text fills its main argument. Output is JSON. `NTUMODS_MCP_URL` points it at another server. MIT licence.
