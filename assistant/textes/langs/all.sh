#!/bin/bash
# les onze langues, dans l'ordre
bash /home/claude/scratch/voix/src/all_fr.sh > /tmp/fr.log 2>&1; python3 /home/claude/scratch/voix/langs/en_rest.py > /tmp/en.log 2>&1; cd /home/claude/scratch/voix/langs && python3 more8.py > /tmp/more8.log 2>&1 || cat /tmp/more8.log; grep -v "^{\|^$" /tmp/more8.log | grep -v "{} \[" ; tail -1 /tmp/en.log
python3 /home/claude/scratch/voix/langs/round4.py
