# Commands

## Windows (PowerShell)
```
winget install OpenJS.NodeJS.LTS
winget install Git.Git
winget install Python.Python.3.12
winget install astral-sh.uv
```
## macOS
```
brew install node git python uv
```
Install Blender 5.2 LTS from blender.org. Restart the terminal.

## Blender bridge
```
uvx mcp-for-blender setup
```
For Claude Code, manual alternative: `claude mcp add --scope user blender -- uvx mcp-for-blender`
In Blender: press N > MCP for Blender > tick Poly Haven > Start MCP Server.
If the add-on is missing, follow github.com/ahujasid/mcp-for-blender.
It runs arbitrary Python in Blender: save other work first.

## Project
```
mkdir season-journey
# unzip this pack into it, then:
cd season-journey
git init
python tools/fetch_polyhaven.py --dry-run
python tools/fetch_polyhaven.py
```

## Start the agent
```
claude "Read PROMPT.md fully, open the images in refs/, then do Phase 0 only and stop at the gate."
```
Other agents: paste the same sentence. After each gate: `next`.
