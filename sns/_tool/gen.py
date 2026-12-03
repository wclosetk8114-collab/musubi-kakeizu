# usage: python3 gen.py spec.json outdir
# spec: [{"id":"p07","slides":[[head_lines, body_paras], ...]}]  (slide 1 = text cover fallback; real cover comes from AI)
import json, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.chdir(os.path.dirname(os.path.abspath(__file__)))
from render2 import render
CTA=(["あなたの家の物語を、","一緒に[ひもとき]ませんか。"],[["何を知りたいか。","誰に、何を残したいか。","まずは、その想いをお聞かせください。"],["無料相談｜オンライン・最大60分","プロフィールのリンクから"]])
spec=json.load(open(sys.argv[1])); out=sys.argv[2]; os.makedirs(out,exist_ok=True)
for p in spec:
    slides=p['slides']+[CTA]
    for i,(h,b) in enumerate(slides,1):
        render(h,b,i,len(slides),f"{out}/{p['id']}-{i}.jpg")
print('ok')
