"""Lädt Vorlagen von Poly Haven in den aktuellen Ordner: python -I laden.py t:asphalt_02:1k m:covered_car:1k h:the_sky_is_on_fire:2k"""
import json,sys,urllib.request,os,concurrent.futures as cf
def get(u):
    return urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'asset-build'}),timeout=60).read()
def one(job):
    kind,k,res=job
    try:
        f=json.loads(get('https://api.polyhaven.com/files/'+k)); out=[]
        os.makedirs(k,exist_ok=True)
        if kind=='t':
            for m,n in [('Diffuse','diff'),('nor_gl','nor'),('Rough','rough'),('AO','ao')]:
                if m in f: out.append((f[m][res]['jpg']['url'],f'{k}/{n}.jpg'))
        elif kind=='m':
            g=f['gltf'][res]['gltf']; out.append((g['url'],f'{k}/{k}.gltf'))
            for p,v in g['include'].items(): out.append((v['url'],f'{k}/{p}'))
        else: out+=[(f['hdri'][res]['hdr']['url'],f'{k}/{res}.hdr'),(f['tonemapped']['url'],f'{k}/ton.jpg')]
        n=0
        for u,p in out:
            os.makedirs(os.path.dirname(p),exist_ok=True)
            if not os.path.exists(p): open(p,'wb').write(get(u))
            n+=os.path.getsize(p)
        return f'{k} {n>>10}K'
    except Exception as e: return f'{k} FEHLER {e!r}'
jobs=[tuple(a.split(':')) for a in sys.argv[1:]]
with cf.ThreadPoolExecutor(6) as ex:
    for r in ex.map(one,jobs): print(r,end='; ')
