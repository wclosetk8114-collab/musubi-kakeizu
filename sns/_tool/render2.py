from PIL import Image, ImageDraw, ImageFont
import json
F='/usr/share/fonts/opentype/noto/'
def font(w,size):
    for i in range(5):
        f=ImageFont.truetype(F+f'NotoSerifCJK-{w}.ttc',size,index=i)
        if 'JP' in f.getname()[0]: return f
GOLD=(160,112,38); INK=(22,22,26)
def width(d,segs,f,sp): return sum(d.textlength(ch,font=f)+sp for t,c in segs for ch in t)-sp
def draw_line(im,y,segs,f,sp):
    d=ImageDraw.Draw(im); x=(im.width-width(d,segs,f,sp))/2
    for t,c in segs:
        for ch in t:
            d.text((x,y),ch,font=f,fill=GOLD if c=='g' else INK); x+=d.textlength(ch,font=f)+sp
def parse(s):  # "...[gold]..." brackets mark gold
    segs=[];cur='';mode='k'
    for ch in s:
        if ch=='[': segs.append((cur,mode));cur='';mode='g'
        elif ch==']': segs.append((cur,mode));cur='';mode='k'
        else: cur+=ch
    segs.append((cur,mode)); return [x for x in segs if x[0]]
def render(head,body,page,total,out):
    im=Image.open('bg.png').convert('RGB'); d=ImageDraw.Draw(im)
    heads=[parse(h) for h in head]
    size=104
    while True:
        hf=font('Bold',size)
        if max(width(d,h,hf,2) for h in heads)<=1000: break
        size-=2
    bf=font('Medium',41)
    for para in body:
        for l in para:
            w=width(d,[(l,'k')],bf,7)
            if w>1000: print('TOO WIDE',out,l,w)
    nlines=sum(len(p) for p in body)
    y=280
    for h in heads: draw_line(im,y,h,hf,2); y+=int(size*1.32)
    y+=40
    for para in body:
        for l in para: draw_line(im,y,[(l,'k')],bf,7); y+=64
        y+=26
    if y>990: print('LOW',out,y)
    pf=font('Medium',26)
    draw_line(im,1318,[(f'{page:02d} / {total:02d}','k')],pf,4)
    im.resize((1080,1350),Image.LANCZOS).save(out,quality=90)
