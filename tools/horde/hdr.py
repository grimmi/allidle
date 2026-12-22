import numpy as np
def read(path):
    d=open(path,'rb').read(); i=d.index(b'\n\n')+2; j=d.index(b'\n',i); _,h,_,w=d[i:j].split(); h,w=int(h),int(w); p=j+1; a=np.frombuffer(d,'u1'); out=np.zeros((h,w,4),'u1')
    for y in range(h):
        p+=4
        for c in range(4):
            x=0
            while x<w:
                n=int(a[p]); p+=1
                if n>128: out[y,x:x+n-128,c]=a[p]; p+=1; x+=int(n)-128
                else: out[y,x:x+n,c]=a[p:p+n]; p+=int(n); x+=int(n)
    return out[...,:3]*np.ldexp(1.0,out[...,3:].astype(int)-136)
