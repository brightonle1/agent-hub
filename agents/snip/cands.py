import json,glob,os,sys,numpy as np
sys.path.insert(0,'.'); from snip import load
clips=load(sys.argv[1],'.'); out=[]
for c in clips:
    v,a=c['v'],c['a']; t=v[:,0]; ok=(t>1.5)&(t<c['dur']-1.5)
    peak=np.array([a[(a[:,0]>x-0.4)&(a[:,0]<x+0.4),1].max(initial=0) for x in t])
    z=lambda x:(x-np.median(x))/(np.std(x)+1e-6)
    act=z(peak)+0.5*z(v[:,1])+0.5*z(v[:,2]); act[~ok]=-99; act[v[:,1]>np.percentile(v[:,1],95)]-=3
    # cinematic: steady (low local motion variance), sharp, some gentle motion
    st=np.array([v[max(0,i-1):i+2,1].std() for i in range(len(v))])
    cin=z(v[:,2])-z(st)-0.5*np.abs(z(v[:,1])); cin[~ok]=-99
    n=max(2,min(6,int(c['dur']//25)))
    def top(s,k,gap,ex=[]):
        r=[]
        for i in np.argsort(-s):
            if s[i]<-50: break
            if all(abs(t[i]-x)>gap for x in r+ex): r.append(t[i])
            if len(r)==k: break
        return r
    A=top(act,n,8); C=top(cin,max(2,n*2//3),8,A)
    out+=[[c['key'],round(x,2),'A'] for x in A]+[[c['key'],round(x,2),'C'] for x in C]
out.sort(); json.dump(out,open('cands.json','w')); print(len(out)); 
from collections import Counter; print(Counter(k for k,_,_ in out))
