import json,glob,numpy as np
C={}
for f in sorted(glob.glob('03*_*.json')):
    d=json.load(open(f)); k=f[2:4]
    v=np.array(d['v']); a=np.array(d['a']); ta=d['ss']+np.arange(len(a))*0.2
    c=C.setdefault(k,{'v':[], 'a':[]}); c['v'].append(v); c['a'].append(np.c_[ta,a])
for k,c in C.items():
    c['v']=np.vstack(c['v']); c['v']=c['v'][np.argsort(c['v'][:,0])]; c['a']=np.vstack(c['a'])
picks=json.load(open('picks.json'))
def feat(k,t):
    v=C[k]['v']; a=C[k]['a']
    i=np.argmin(abs(v[:,0]-t)); j=np.argmin(abs(a[:,0]-t))
    return v[i,1],v[i,2],v[i,3],a[max(0,j-2):j+3,1].max()
print('clip  t   | motion  sharp  bright  audio | pct-rank of motion/audio within clip')
P=set()
for k,t,d,at in picks:
    m,s,b,au=feat(k,t+d/2); v=C[k]['v']; a=C[k]['a']
    print(k,'%6.1f'%t,'| %5.1f %6.0f %5.0f %5.1f |'%(m,s,b,au), '%3.0f%% %3.0f%%'%((v[:,1]<m).mean()*100,(a[:,1]<au).mean()*100))
print()
for k,c in C.items():
    v=c['v'];a=c['a']; print(k,'len %.0f'%v[-1,0],'motion med %.1f p90 %.1f'%(np.median(v[:,1]),np.percentile(v[:,1],90)),'audio med %.1f p90 %.1f'%(np.median(a[:,1]),np.percentile(a[:,1],90)),'bright med %.0f'%np.median(v[:,3]))
