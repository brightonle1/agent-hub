import json,sys,subprocess,os
shots=json.load(open(sys.argv[1])); folder=sys.argv[2]; lut=sys.argv[3]; out=sys.argv[4]
names={f[21:23]:os.path.join(folder,f) for f in os.listdir(folder) if f.startswith('DJI')}
os.makedirs('seg',exist_ok=True); lst=[]
for i,(k,t,d,kind) in enumerate(shots):
    s=f'seg/{i:02d}.mp4'; lst.append(f"file '{i:02d}.mp4'")
    subprocess.run(['ffmpeg','-v','error','-y','-ss',str(t),'-i',names[k],'-t',str(d),'-vf',f'crop=2880:2160,scale=720:540,lut3d=file={lut},setsar=1,fps=30000/1001','-af','aresample=48000','-ac','2','-c:v','libx264','-preset','veryfast','-crf','22','-c:a','aac','-b:a','128k',s],check=True)
open('seg/list.txt','w').write('\n'.join(lst))
subprocess.run(['ffmpeg','-v','error','-y','-f','concat','-safe','0','-i','seg/list.txt','-c:v','libx264','-preset','veryfast','-crf','22','-c:a','aac',out],check=True)
