"""Create editable PowerPoint and SVG previews using only Python's standard library."""
from pathlib import Path
import base64, html, struct, zipfile
from xml.sax.saxutils import escape

OUT = Path(__file__).resolve().parent
ROOT = OUT.parent.parent
BLUE, INK, GREEN, PAPER = '748DB5', '263748', '496A50', 'F7F8FA'
slides = []

def rect(x,y,w,h,fill,stroke=None):
    return dict(kind='rect',x=x,y=y,w=w,h=h,fill=fill,stroke=stroke)
def text(x,y,w,h,lines,size=25,color=INK,bold=False):
    return dict(kind='text',x=x,y=y,w=w,h=h,lines=lines.split('\n'),size=size,color=color,bold=bold)
def pic(x,y,w,h,path,crop=(0,0,0,0)):
    return dict(kind='pic',x=x,y=y,w=w,h=h,path=ROOT/path,crop=crop)
def base(n,sub):
    return [rect(0,0,1600,900,BLUE),text(44,24,1500,64,'3. 課題解決策と作品説明',42,'FFFFFF',True),
      text(48,98,1450,40,sub,24,'FFFFFF'),
      text(48,858,1400,25,'まなびあいの森  |  AIに教えて、学びを育てる',17,'FFFFFF'),
      text(1460,854,100,30,f'{n} / 3',21,'FFFFFF')]

s=base(1,'「勉強した」から、「自分の言葉で説明できる」へ。')
s += [rect(40,160,1040,270,PAPER),text(64,180,980,45,'1. 課題｜理解の確認と、学習の継続が難しい',30,INK,True),
 text(68,246,970,170,'・正解しただけで、理解したつもりになりやすい。\n・時間や解いた量だけでは、理解の曖昧さが見えにくい。\n・一人では集中や、勉強を続ける意欲を保ちにくい。',27),
 rect(40,448,1040,382,PAPER),text(64,470,980,45,'2. 解決方法｜説明を点数にし、成長につなげる',30,INK,True),
 text(68,535,970,250,'① AIペットに教える\n　学習内容を説明し、質問に答えて理解を確かめる。\n② 正確性・具体性を経験値にする\n　説明の内容を確認し、最大35 XPをペットの成長へ。\n③ 仲間と学ぶ\n　3D自習室で仲間の学習状態を感じ、継続を支える。',26),
 rect(1100,160,460,670,PAPER),text(1124,180,412,44,'3D自習室の実画面',28,INK,True),
 pic(1169,238,322,505,Path('screenshots/avatar-reference/lowpoly-room-desk.png'),(0,0,0,0.275)),
 text(1128,760,400,58,'空いている席を選び、\n仲間のいる空間で勉強する。',22)]
slides.append(s)

s=base(2,'作品の核：AIに話して、説明から伝わる学びを点数にする。')
s += [rect(40,160,1520,104,PAPER),text(68,183,1460,60,'学習内容を説明  →  AIが内容を確認  →  XPに換算  →  ペットが成長',30,INK,True),
 rect(40,282,990,405,PAPER),text(64,302,940,45,'何を点数にする？｜正確性と具体性の2観点',30,INK,True)]
rows=[('基本点','説明を保存する','10 XP'),('正確性','主要な主張がおおむね正確','＋15 XP'),('十分具体的','具体的な事実・数値・手順・因果関係','＋10 XP'),('一部具体的','内容はあるが、対象や条件の説明が不足','＋5 XP')]
for i,(a,b,c) in enumerate(rows):
    y=365+i*65
    s += [rect(64,y,942,57,'E8EDF3' if i%2==0 else 'FFFFFF'),text(80,y+9,175,43,a,23,INK,True),text(258,y+10,596,43,b,21),text(864,y+8,140,43,c,25,GREEN,True)]
s += [text(70,636,925,38,'※具体性の加点は、正確性を確認できた場合のみ。',21),
 rect(40,705,990,125,'EAF0E6'),text(64,720,940,36,'成長への換算例：10 ＋ 15 ＋ 10 ＝ 35 XP',29,GREEN,True),
 text(66,766,938,45,'文字数やキーワードの数では加点しない。確認が必要な場合も基本10 XP。',20),
 rect(1050,282,510,548,PAPER),text(1075,303,460,40,'点数と、その理由を表示',27,INK,True),
 pic(1093,360,424,337,Path('docs/design/screenshots/2026-10-26-quality/reflection-feedback-mobile.png'),(0.05,0.438,0.05,0.447)),
 text(1078,710,455,42,'画面確認用の固定応答による表示例',18),
 text(1078,753,455,58,'AIの判断には誤りがあり得るため、\n成績・能力の判定には使わない。',21)]
slides.append(s)

s=base(3,'アーキテクチャ｜画面・AI処理・データ保存の役割と、データの流れ')
s += [rect(40,170,410,560,PAPER),
 text(64,192,365,44,'利用者のブラウザ',30,INK,True),
 text(64,254,365,60,'Next.js / React\nTypeScript',25,GREEN,True),
 text(64,340,365,130,'・席選択・学習タイマー\n・説明や回答の入力\n・評価と成長の表示',25),
 rect(64,492,362,105,'E8EDF3'),
 text(82,506,330,77,'Three.js\n3D空間・アバターの描画',21,INK,True),
 text(64,627,362,75,'study-core（共有ロジック）\nデータ型・成長計算など',21),
 rect(620,170,440,300,PAPER),
 text(644,192,392,44,'Next.js サーバー',30,INK,True),
 text(644,254,392,40,'API：/api/reflection',24,GREEN,True),
 text(644,313,392,130,'・ログイン・入力の検証\n・AI利用回数の制限\n・APIキーを管理して呼び出し',23),
 text(464,260,150,64,'説明・回答\nを送信',21,'FFFFFF'),
 text(486,319,100,65,'⇄',46,'FFFFFF',True),
 text(464,395,150,55,'評価・質問\nを返す',21,'FFFFFF'),
 rect(1220,170,340,300,PAPER),
 text(1244,192,292,44,'OpenAI API',30,INK,True),
 text(1244,268,292,160,'・正確性・具体性の判断\n・判断理由を返す\n・質問・反応を生成',20),
 text(1078,260,136,54,'内容を送信',21,'FFFFFF'),
 text(1092,319,110,65,'⇄',46,'FFFFFF',True),
 text(1078,395,136,55,'判断結果を\n返す',21,'FFFFFF'),
 text(777,483,100,62,'⇅',43,'FFFFFF',True),
 text(879,491,500,55,'認証確認・AI利用枠の予約',22,'FFFFFF'),
 rect(620,560,940,170,'EAF0E6'),
 text(644,577,880,42,'Supabase｜認証・保存・リアルタイム同期',29,GREEN,True),
 text(644,634,880,80,'Auth：ログイン　　Postgres：学習記録・ペット・XP\nRealtime：在室・学習状態　　RLS：本人／同じ部屋の情報だけ参照',20),
 text(458,559,158,55,'認証・保存\n在室同期',20,'FFFFFF'),
 text(485,616,105,65,'⇄',46,'FFFFFF',True),
 rect(40,754,1520,76,PAPER),
 text(64,772,1470,42,'設計の要点：AIキーはサーバー内で管理。学習本文は部屋に共有せず、AIが使えないときも記録を継続。',23,INK,True)]
slides.append(s)

def e(v): return escape(str(v), {'"':'&quot;'})
def emu(v): return round(v*7620)
def xfrm(o): return f'<a:xfrm><a:off x="{emu(o["x"])}" y="{emu(o["y"])}"/><a:ext cx="{emu(o["w"])}" cy="{emu(o["h"])}"/></a:xfrm>'
NS='http://schemas.openxmlformats.org'
def shape(o,idx,rid=None):
    nv=f'<p:cNvPr id="{idx}" name="Element {idx}"/>'
    if o['kind']=='pic':
        l,t,r,b=o['crop']
        return f'<p:pic><p:nvPicPr>{nv}<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="{rid}"/><a:srcRect l="{round(l*100000)}" t="{round(t*100000)}" r="{round(r*100000)}" b="{round(b*100000)}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>{xfrm(o)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>'
    fill=f'<a:solidFill><a:srgbClr val="{o["fill"]}"/></a:solidFill>' if o['kind']=='rect' else '<a:noFill/>'
    body=''
    if o['kind']=='text':
        paras=[]
        for line in o['lines']:
            paras.append(f'<a:p><a:pPr><a:lnSpc><a:spcPct val="115000"/></a:lnSpc></a:pPr><a:r><a:rPr lang="ja-JP" sz="{round(o["size"]*75)}" b="{int(o["bold"])}"><a:solidFill><a:srgbClr val="{o["color"]}"/></a:solidFill><a:latin typeface="Yu Gothic"/><a:ea typeface="Yu Gothic"/></a:rPr><a:t>{e(line)}</a:t></a:r><a:endParaRPr lang="ja-JP"/></a:p>')
        body='<p:txBody><a:bodyPr wrap="square" lIns="0" rIns="0" tIns="0" bIns="0" anchor="t"/><a:lstStyle/>'+''.join(paras)+'</p:txBody>'
    return f'<p:sp><p:nvSpPr>{nv}<p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>{xfrm(o)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>{fill}<a:ln><a:noFill/></a:ln></p:spPr>{body}</p:sp>'
def rels(items): return '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="'+NS+'/package/2006/relationships">'+''.join(f'<Relationship Id="{a}" Type="{NS}/officeDocument/2006/relationships/{b}" Target="{c}"/>' for a,b,c in items)+'</Relationships>'
def tree(): return '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'
decl=f'xmlns:a="{NS}/drawingml/2006/main" xmlns:r="{NS}/officeDocument/2006/relationships" xmlns:p="{NS}/presentationml/2006/main"'
files={}
files['_rels/.rels']=rels([('rId1','officeDocument','ppt/presentation.xml')])
files['ppt/presentation.xml']=f'<p:presentation {decl}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId4"/></p:sldMasterIdLst><p:sldIdLst>'+''.join(f'<p:sldId id="{256+i}" r:id="rId{i}"/>' for i in range(1,4))+'</p:sldIdLst><p:sldSz cx="12192000" cy="6858000" type="screen16x9"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>'
files['ppt/_rels/presentation.xml.rels']=rels([(f'rId{i}','slide',f'slides/slide{i}.xml') for i in range(1,4)]+[('rId4','slideMaster','slideMasters/slideMaster1.xml')])
files['ppt/slideMasters/slideMaster1.xml']=f'<p:sldMaster {decl}><p:cSld><p:spTree>{tree()}</p:spTree></p:cSld><p:clrMap accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" bg1="lt1" bg2="lt2" folHlink="folHlink" hlink="hlink" tx1="dk1" tx2="dk2"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>'
files['ppt/slideMasters/_rels/slideMaster1.xml.rels']=rels([('rId1','slideLayout','../slideLayouts/slideLayout1.xml'),('rId2','theme','../theme/theme1.xml')])
files['ppt/slideLayouts/slideLayout1.xml']=f'<p:sldLayout {decl} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>{tree()}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>'
files['ppt/slideLayouts/_rels/slideLayout1.xml.rels']=rels([('rId1','slideMaster','../slideMasters/slideMaster1.xml')])
colors={'dk1':INK,'lt1':'FFFFFF','dk2':GREEN,'lt2':PAPER,'accent1':BLUE,'accent2':GREEN,'accent3':'CAA660','accent4':'A57766','accent5':'8B99AD','accent6':'B6BDA1','hlink':'456AA0','folHlink':'746080'}
files['ppt/theme/theme1.xml']=f'<a:theme xmlns:a="{NS}/drawingml/2006/main" name="Manabi"><a:themeElements><a:clrScheme name="Manabi">'+''.join(f'<a:{k}><a:srgbClr val="{v}"/></a:{k}>' for k,v in colors.items())+'</a:clrScheme><a:fontScheme name="Japanese"><a:majorFont><a:latin typeface="Yu Gothic"/><a:ea typeface="Yu Gothic"/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Yu Gothic"/><a:ea typeface="Yu Gothic"/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Simple"><a:fillStyleLst>'+('<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'*3)+'</a:fillStyleLst><a:lnStyleLst>'+('<a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln>'*3)+'</a:lnStyleLst><a:effectStyleLst>'+('<a:effectStyle><a:effectLst/></a:effectStyle>'*3)+'</a:effectStyleLst><a:bgFillStyleLst>'+('<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'*3)+'</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>'
media=0
for si,slide in enumerate(slides,1):
    elements=[]; relationships=[('rId1','slideLayout','../slideLayouts/slideLayout1.xml')]; svg=[]
    for idx,o in enumerate(slide,2):
        rid=None
        if o['kind']=='pic':
            media+=1; rid=f'rId{len(relationships)+1}'; name=f'image{media}.png'
            data=o['path'].read_bytes(); files[f'ppt/media/{name}']=data
            relationships.append((rid,'image',f'../media/{name}'))
            iw,ih=struct.unpack('>II',data[16:24]); l,t,r,b=o['crop']; scaleX=o['w']/(iw*(1-l-r)); scaleY=o['h']/(ih*(1-t-b))
            clip=f'clip{idx}'
            svg.append(f'<defs><clipPath id="{clip}"><rect x="{o["x"]}" y="{o["y"]}" width="{o["w"]}" height="{o["h"]}"/></clipPath></defs><image clip-path="url(#{clip})" x="{o["x"]-iw*l*scaleX}" y="{o["y"]-ih*t*scaleY}" width="{iw*scaleX}" height="{ih*scaleY}" preserveAspectRatio="none" href="data:image/png;base64,{base64.b64encode(data).decode()}"/>')
        elif o['kind']=='rect': svg.append(f'<rect x="{o["x"]}" y="{o["y"]}" width="{o["w"]}" height="{o["h"]}" fill="#{o["fill"]}"/>')
        else:
            for li,line in enumerate(o['lines']):
                svg.append(f'<text x="{o["x"]}" y="{o["y"]+o["size"]+li*o["size"]*1.15}" font-family="Yu Gothic,Meiryo,sans-serif" font-size="{o["size"]}" font-weight="{700 if o["bold"] else 400}" fill="#{o["color"]}" xml:space="preserve">{e(line)}</text>')
        elements.append(shape(o,idx,rid))
        assert 0<=o['x'] and o['x']+o['w']<=1600 and 0<=o['y'] and o['y']+o['h']<=900
    files[f'ppt/slides/slide{si}.xml']=f'<p:sld {decl}><p:cSld><p:spTree>{tree()}{"".join(elements)}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>'
    files[f'ppt/slides/_rels/slide{si}.xml.rels']=rels(relationships)
    (OUT/f'slide-{si}.svg').write_text('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900">'+''.join(svg)+'</svg>',encoding='utf-8')
overrides=[('/ppt/presentation.xml','presentationml.presentation.main'),('/ppt/slideMasters/slideMaster1.xml','presentationml.slideMaster'),('/ppt/slideLayouts/slideLayout1.xml','presentationml.slideLayout'),('/ppt/theme/theme1.xml','theme')]+[(f'/ppt/slides/slide{i}.xml','presentationml.slide') for i in range(1,4)]
files['[Content_Types].xml']=f'<Types xmlns="{NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>'+''.join(f'<Override PartName="{p}" ContentType="application/vnd.openxmlformats-officedocument.{c}+xml"/>' for p,c in overrides)+'</Types>'
with zipfile.ZipFile(OUT/'manabi-contest.pptx','w',zipfile.ZIP_DEFLATED) as z:
    for path,data in files.items(): z.writestr(path,data)
(OUT/'preview.html').write_text('<!doctype html><html lang="ja"><meta charset="utf-8"><title>まなびあいの森｜応募スライド</title><style>body{margin:24px;background:#263748;font-family:sans-serif;color:white}img{display:block;width:100%;max-width:1600px;margin:24px auto;box-shadow:0 4px 20px #0004}@media print{body{margin:0;background:white}img{margin:0;break-after:page;box-shadow:none}@page{size:landscape;margin:0}}</style>'+''.join(f'<img src="slide-{i}.svg" alt="課題解決策と作品説明 {i}/3">' for i in range(1,4))+'</html>',encoding='utf-8')
# Parse every XML part and check all internal relationship targets resolve.
import xml.etree.ElementTree as ET, posixpath
for path,data in files.items():
    if path.endswith(('.xml','.rels')): ET.fromstring(data)
    if path.endswith('.rels'):
        parent=posixpath.dirname(posixpath.dirname(path))
        for rel in ET.fromstring(data):
            target=posixpath.normpath(posixpath.join(parent,rel.attrib['Target']))
            assert target in files,(path,target)
print('Created 3 slides; XML, relationships, and shape boundaries validated.')
