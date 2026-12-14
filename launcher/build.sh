#!/usr/bin/env bash
# Builds SPLATS.exe (x86_64 Windows GUI) with zig from any OS. Needs: python3 -m pip install ziglang==0.17.1
# The icon (splats.ico) is committed: make_icon.py draws it again only when the logo changes (it needs Chrome).
set -euo pipefail
cd "$(dirname "$0")"
"${PYTHON:-python3}" -m ziglang cc -target x86_64-windows-gnu -O2 -municode -Wl,--subsystem,windows -Wall -Wextra \
  launcher.c launcher.rc -o "${1:-SPLATS.exe}" -lshell32 -luser32 -ladvapi32 -lwinmm
echo "built ${1:-SPLATS.exe}"
