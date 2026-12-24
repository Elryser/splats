#!/bin/bash
cd /home/claude/splats && timeout ${T:-150} dn run -A --config deno.json /home/claude/scratch/voix/dire.ts "$@" 2>&1 | grep -v "^\[\|^20[0-9][0-9]-"
