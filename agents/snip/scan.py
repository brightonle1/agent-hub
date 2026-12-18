import subprocess, sys, json, numpy as np, os
src=sys.argv[1]; out=sys.argv[2]; ss=float(sys.argv[3]); dd=float(sys.argv[4]); FPS=1/1.001; W,H=192,108
cmd=['ffmpeg','-v','error','-threads','0','-skip_frame','nokey','-ss',str(ss),'-t',str(dd),'-i',src,'-vf',f'scale={W}:{H}:flags=fast_bilinear,format=gray','-vsync','0','-f','rawvideo','-']
p=subprocess.Popen(cmd,stdout=subprocess.PIPE)
prev=None; rows=[]; i=0
while True:
    b=p.stdout.read(W*H)
    if len(b)<W*H: break
    f=np.frombuffer(b,np.uint8).reshape(H,W).astype(np.int16)
    mot=float(np.abs(f-prev).mean()) if prev is not None else 0.0
    lap=f[1:-1,1:-1]*4-f[:-2,1:-1]-f[2:,1:-1]-f[1:-1,:-2]-f[1:-1,2:]
    rows.append([round(ss+i/FPS,2),round(mot,2),round(float(lap.var()),1),round(float(f.mean()),1)])
    prev=f; i+=1
# audio rms per 0.2s
a=subprocess.run(['ffmpeg','-v','error','-ss',str(ss),'-t',str(dd),'-i',src,'-vn','-ac','1','-ar','8000','-f','s16le','-'],capture_output=True).stdout
x=np.frombuffer(a,np.int16).astype(np.float32); n=1600
rms=[round(float(20*np.log10(np.sqrt((x[k:k+n]**2).mean())+1)),1) for k in range(0,len(x)-n,n)]
json.dump({'src':os.path.basename(src),'ss':ss,'fps':FPS,'v':rows,'a':rms},open(out,'w'))
print('done',src,len(rows),len(rms))
