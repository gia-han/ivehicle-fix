#!/bin/sh
# Runs `swift test`. Command Line Tools (no Xcode) doesn't put its Testing framework on the search path, so add it.
set -e
cd "$(dirname "$0")"
DEV="$(xcode-select -p)"
if [ "$DEV" = /Library/Developer/CommandLineTools ]; then
  F="$DEV/Library/Developer/Frameworks"
  L="$DEV/Library/Developer/usr/lib"
  set -- -Xswiftc -F -Xswiftc "$F" -Xlinker -F -Xlinker "$F" -Xlinker -rpath -Xlinker "$F" -Xlinker -rpath -Xlinker "$L" "$@"
fi
exec swift test "$@"
