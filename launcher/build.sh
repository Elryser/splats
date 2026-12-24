#!/usr/bin/env bash
# Builds SPLATS.exe and, given a second name, SPLATS-micro.exe (x86_64 Windows GUI) with zig from any OS. Needs: python3 -m pip install ziglang==0.17.1
# The icon (splats.ico) is committed: make_icon.py draws it again only when the logo changes (it needs Chrome).
set -euo pipefail
cd "$(dirname "$0")"
# The version Windows shows for SPLATS.exe is the app's (../app in the repository, ../../app in the folder given to players).
for config in ../app/config.ts ../../app/config.ts; do [ -f "$config" ] && break; done
version="$(sed -n 's/^export const APP_VERSION = "\([0-9][0-9.]*\)".*/\1/p' "$config" | tr -d '\r')"
[ -n "$version" ] || { echo "no APP_VERSION in $config" >&2; exit 1; }
IFS=. read -r major minor patch <<< "$version"
printf '// Written by build.sh.\n#define SPLATS_VERSION_NUMBERS %d,%d,%d,0\n#define SPLATS_VERSION "%s"\n' "$major" "$minor" "${patch:-0}" "$version" > version.h
"${PYTHON:-python3}" -m ziglang cc -target x86_64-windows-gnu -O2 -municode -Wl,--subsystem,windows -Wall -Wextra \
  launcher.c launcher.rc -o "${1:-SPLATS.exe}" -lshell32 -luser32 -ladvapi32 -lwinmm -lole32 -lcrypt32
echo "built ${1:-SPLATS.exe} $version"
if [ -n "${2:-}" ]; then
  "${PYTHON:-python3}" -m ziglang cc -target x86_64-windows-gnu -O2 -municode -Wl,--subsystem,windows -Wall -Wextra \
    micro.c micro.rc -o "$2" -lole32 -lws2_32 -luser32 -lshell32
  echo "built $2 $version"
fi
