#!/bin/bash
# refait fr.json dans l'ordre
cd /home/claude/scratch/voix/src
for f in fr_json fr_more fr_aloud fr_drive fr_topics fr_extra fr_coach fr_pro fr_rest fr_own fr_put_turns fr_sounds; do python3 $f.py >/dev/null || echo "ECHEC $f"; done
python3 ../langs/round2.py fr
python3 keys.py | head -1
