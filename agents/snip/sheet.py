import json,os,subprocess,sys
from PIL import Image,ImageDraw
folder=sys.argv[1]; lut=sys.argv[2]; outdir=sys.argv[3]
c=json.load(open('cands.json')); names={f[19:23]:os.path.join(folder,f) for f in os.listdir(folder) if f.startswith('DJI')}
os.makedirs('fr',exist_ok=True); ims=[]
for i,(k,t,kind) in enumerate(c):
    p=f'fr/{i:02d}.jpg'
    if not os.path.exists(p):
        subprocess.run(['ffmpeg','-v','error','-y','-ss',str(t),'-i',names[k],'-frames:v','1','-vf',f'crop=2880:2160,scale=400:300,lut3d=file={lut}',p],check=True)
    im=Image.open(p).convert('RGB'); d=ImageDraw.Draw(im)
    d.rectangle([0,0,150,22],fill=(0,0,0)); d.text((4,5),f'#{i} {k} {t:.0f}s {kind}',fill=(255,255,0)); ims.append(im)
for s in range(0,len(ims),30):
    g=ims[s:s+30]; W=Image.new('RGB',(400*6,300*((len(g)+5)//6)))
    for j,im in enumerate(g): W.paste(im,((j%6)*400,(j//6)*300))
    W.save(os.path.join(outdir,f'cands_{s//30}.jpg'),quality=80)
print('ok')
