import sys; sys.path.insert(0,"/home/claude/scratch/v140")
from addstr import apply
T={}
for l in open(sys.argv[1]):
    l=l.rstrip("\n")
    if not l: continue
    k,*v=l.split("|"); assert len(v)==11,(k,len(v)); T[k]=v
apply(T)
