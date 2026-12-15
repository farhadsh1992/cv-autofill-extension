# Local setup

Use Python 3.11 or newer, SQLite with FTS5, Poppler, Ollama, and optionally the Claude and Codex CLIs. For Apple Intelligence use a compatible Mac with macOS 26, Xcode 26 and Apple Intelligence enabled.

Keep all private files under `~/Library/Application Support/CareerDesk`. The service expects a private settings.json there, with absolute paths and a compatible MCP endpoint exposing search_profile. Replace the examples below. An optional claudeSecond property can point to a separate CLI executable.

```json
{
  "site": "https://example.org/mcp",
  "sources": {"cv":["/absolute/resume.pdf"],"letter":["/absolute/letters"],"research":[]},
  "second": "/absolute/second-profile",
  "boards": ["waabi", "zoox"],
  "model": "qwen3:4b"
}
```

From this directory run the following after configuring the file. The installer copies the service to the private folder and registers a per-user LaunchAgent on localhost port 18764. Reinstall after code edits when no applications are processing.

```sh
D="$HOME/Library/Application Support/CareerDesk"
chmod 700 "$D"
python3 -m venv "$D/env"
"$D/env/bin/pip" install playwright
"$D/env/bin/playwright" install chromium --only-shell
ollama pull all-minilm
ollama pull qwen3:4b
swiftc -parse-as-library -target arm64-apple-macos26.0 apple.swift -o "$D/apple"
"$D/env/bin/python" desk.py index
"$D/env/bin/python" install.py
```

The pair and approval files grant separate permissions. Keep both private. Indexes, reports, source files and settings are local plaintext. Disconnecting the extension retains this data. Stop the service with `launchctl bootout gui/$(id -u)/local.careerdesk` and move ~/Library/LaunchAgents/local.careerdesk.plist outside LaunchAgents to prevent automatic startup.

Run tests with `python3 -m unittest discover`. Tests use synthetic data and mocked workers.
