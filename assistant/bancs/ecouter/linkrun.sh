#!/bin/bash
# usage: linkrun.sh sound.raw ms
/usr/local/bin/dn run -A linktest.ts "$1" "$2" 2>&1 | grep -v -i proxy
