"""Build a timeline from a reviewed candidate list: python3 cut_review.py <clip_folder> <review.json> <out.fcpxml> [title]"""
import json,sys
from snip import load,fcpxml
folder,rev,out=sys.argv[1:4]; title=sys.argv[4] if len(sys.argv)>4 else 'snip'
clips={c['key']:c for c in load(folder,'.')}; cands=json.load(open('cands.json')); R=json.load(open(rev))
shots=[]
for k,d,beat in R['keep']:
    if k=='stutter':
        c=clips['0348']; shots+=[(c,d+i*1.6,0.1 if i<5 else 0.23,'stutter') for i in range(6)]
    elif k=='hero':
        shots.append((clips['0350'],d,1.9,'hero'))
    else:
        key,t,_=cands[k]; shots.append((clips[key],max(0,t-0.15),d,beat.split(',')[0]))
n=fcpxml(shots,out,title)
json.dump([[c['key'][2:],round(t,2),d,b] for c,t,d,b in shots],open(out+'.json','w'))
print(len(shots),'shots',round(n*1001/30000,2),'s')
