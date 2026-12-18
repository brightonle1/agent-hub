#!/bin/bash
# Double-click this file in Finder to start Agent Hub and open it in your browser.
# Close this window (or press Ctrl+C) to stop it.
cd "$(dirname "$0")" || exit 1

if ! command -v node >/dev/null 2>&1; then
  # Homebrew installs node outside the default PATH of a Finder-launched shell.
  for p in /opt/homebrew/bin /usr/local/bin; do [ -x "$p/node" ] && PATH="$p:$PATH"; done
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Agent Hub needs Node.js 18 or newer."
  echo "Install it from https://nodejs.org (LTS), or run: brew install node"
  echo "Then double-click start.command again."
  read -r -p "Press Return to close." _
  exit 1
fi

exec node server.js --open
