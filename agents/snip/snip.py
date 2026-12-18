"""Snip v1: pick moments from raw cooking clips and write an FCPXML timeline.
Usage: python3 snip.py <clip_folder> <features_dir> <out.fcpxml> [title]"""
import json, glob, os, sys, subprocess, numpy as np
FR = 30000/1001
def fr(sec): return int(round(sec*FR))            # seconds -> frames
def rt(frames): return f"{frames*1001}/30000s"     # frames -> fcpxml rational
def tc_frames(tc):                                  # drop-frame timecode -> frame count
    h,m,s,f = map(int, tc.replace(';',':').split(':')); tm=h*60+m
    return (h*3600+m*60+s)*30+f - 2*(tm - tm//10)

def load(folder, feat):
    clips=[]
    for path in sorted(glob.glob(os.path.join(folder,'DJI_*.MP4'))):
        name=os.path.basename(path); key=name[19:23]
        parts=glob.glob(os.path.join(feat,f'{key}_*.json'))
        if not parts: continue
        v=np.vstack([np.array(json.load(open(p))['v']) for p in parts]); v=v[np.argsort(v[:,0])]
        a=np.vstack([np.c_[json.load(open(p))['ss']+np.arange(len(json.load(open(p))['a']))*0.2, json.load(open(p))['a']] for p in parts])
        a=a[np.argsort(a[:,0])]
        tc=subprocess.run(['ffprobe','-v','error','-show_entries','stream_tags=timecode','-of','csv=p=0',path],capture_output=True,text=True).stdout.split()[0]
        dur=float(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',path],capture_output=True,text=True).stdout)
        if dur<2: continue
        clips.append(dict(name=name,key=key,path=path,v=v,a=a,tc=tc_frames(tc),dur=dur,day=name[4:12],time=name[12:18]))
    return clips

def scores(c):
    v,a=c['v'],c['a']
    # audio peak in a +-0.4 s window
    peak=np.array([a[(a[:,0]>t-0.4)&(a[:,0]<t+0.4),1].max(initial=0) for t in v[:,0]])
    z=lambda x:(x-np.median(x))/(np.std(x)+1e-6)
    mot=v[:,1]; shaky=mot>np.percentile(mot,95)
    s=z(peak)+0.6*z(v[:,2])-2.0*shaky
    s[(v[:,0]<1.5)|(v[:,0]>c['dur']-1.5)]=-9   # avoid take starts/ends
    return s

def pick_top(c,s,n,gap=15,exclude=()):
    t=c['v'][:,0]; out=[]
    for i in np.argsort(-s):
        if s[i]<-5: break
        if all(abs(t[i]-x)>gap for x in out+list(exclude)): out.append(t[i])
        if len(out)==n: break
    return sorted(out)

def build(clips):
    clips.sort(key=lambda c:(c['day'],c['time']))
    days=sorted(set(c['day'] for c in clips))
    # opener: a still, sharp flat-lay. Prefer clips shot on an earlier day, else the calmest clip.
    pre=[c for c in clips if c['day']<days[-1]] or [min(clips,key=lambda c:np.median(c['v'][:,1]))]
    op=pre[0]; v=op['v']; calm=-v[:,1]/ (v[:,1].std()+1e-6)+0.5*(v[:,2]-v[:,2].mean())/(v[:,2].std()+1e-6)
    calm[(v[:,0]<2)|(v[:,0]>op['dur']-3)]=-99; t0=v[np.argmax(calm),0]
    shots=[(op,t0,1.43,'open'),(op,max(1.5,t0-3),0.93,'open')]
    main=[c for c in clips if c is not op]
    longest=max(main,key=lambda c:c['dur']); last=main[-1]
    for c in main:
        s=scores(c); n=int(min(3,1+c['dur']//150))
        if c is last:
            ts=pick_top(c,s,1)
            # hero: sharp, calm-ish moment in the final 20% of the last take
            v=c['v']; m=(v[:,0]>c['dur']*0.85)&(v[:,0]<c['dur']-2.5)
            h=np.where(m, (v[:,2]-v[:,2].mean())/v[:,2].std() - np.abs(v[:,1]-np.median(v[:,1]))/v[:,1].std(), -99)
            shots+= [(c,t,0.8,'cut') for t in ts]+[(c,v[np.argmax(h),0],1.9,'hero')]
            continue
        ts=pick_top(c,s,n)
        shots+=[(c,t,0.6 if i%2==0 else 0.45,'cut') for i,t in enumerate(ts)]
        if c is longest:
            # stutter run: 6 x 0.1 s samples, ~1.5 s apart, from a steady stretch
            v=c['v']; win=9; best=None
            for i in range(len(v)):
                seg=v[(v[:,0]>=v[i,0])&(v[:,0]<v[i,0]+win)]
                if len(seg)<win-1 or v[i,0]+win>c['dur']-1: continue
                if any(abs(v[i,0]+win/2-t)<win for t in ts): continue
                sc=seg[:,2].mean()/v[:,2].mean()-seg[:,1].std()/(v[:,1].std()+1e-6)
                if best is None or sc>best[0]: best=(sc,v[i,0])
            if best:
                shots+=[(c,best[1]+k*1.6,0.1 if k<5 else 0.23,'stutter') for k in range(6)]
    return shots

def fcpxml(shots, out, title):
    assets={}; res=[]; spine=[]; off=0
    for c,_,_,_ in shots:
        if c['key'] in assets: continue
        rid=f"r{len(assets)+2}"; assets[c['key']]=rid
        res.append(f'<asset id="{rid}" name="{c["name"]}" start="{rt(c["tc"])}" duration="{rt(fr(c["dur"]))}" hasVideo="1" hasAudio="1" format="r1" audioSources="1" audioChannels="2"><media-rep kind="original-media" src="file://{c["path"].replace(os.environ["HOME"]+"/mnt","/Users/brightonle/Movies/Vlogs")}"/></asset>')
    for c,t,d,kind in shots:
        df=max(1,fr(d))
        spine.append(f'<asset-clip ref="{assets[c["key"]]}" name="{c["name"]} [{kind}]" offset="{rt(off)}" start="{rt(c["tc"]+fr(t))}" duration="{rt(df)}" format="r1" tcFormat="DF"><adjust-transform scale="1.05 1.05"/></asset-clip>')
        off+=df
    x=f'''<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.10">
<resources>
<format id="r0" name="FFVideoFormatRateUndefined" width="2880" height="2160" frameDuration="1001/30000s"/>
<format id="r1" name="FFVideoFormat3840x2160p2997" width="3840" height="2160" frameDuration="1001/30000s"/>
{chr(10).join(res)}
</resources>
<library><event name="Snip"><project name="{title}">
<sequence format="r0" duration="{rt(off)}" tcStart="0s" tcFormat="DF">
<spine>
{chr(10).join(spine)}
</spine>
</sequence></project></event></library>
</fcpxml>'''
    open(out,'w').write(x)
    return off

if __name__=='__main__':
    folder,feat,out=sys.argv[1:4]; title=sys.argv[4] if len(sys.argv)>4 else 'snip'
    clips=load(folder,feat); shots=build(clips); n=fcpxml(shots,out,title)
    json.dump([[c['key'][2:],round(t,2),d,k] for c,t,d,k in shots],open(out+'.json','w'))
    print(f'{len(shots)} shots, {n/FR:.1f}s'); [print(c['key'],f'{t:7.1f}',d,k) for c,t,d,k in shots]
