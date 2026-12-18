"""Contact sheets for the real camera plates or frames of the working print."""
from pathlib import Path
import sys, json
from PIL import Image,ImageDraw,ImageFont
here=Path(__file__).resolve().parents[2]
root=here/'.qa/trailer'
mode=sys.argv[1] if len(sys.argv)>1 else 'scout'
w=300 if mode=='scout' else 360
h=round(w*1608/3840)
fnt=ImageFont.truetype('C:/Windows/Fonts/arial.ttf',13)
select=sys.argv[2].split(',') if len(sys.argv)>2 else []
cfg=json.loads((root/'edit.json').read_text())
todo=[q for q in cfg if q['type']=='plate' and (not select or q['id'] in select) and (root/mode/q['id']/'shot.json').is_file()]
for i in range(0,len(todo),7):
    batch=todo[i:i+7]
    sheet=Image.new('RGB',(w*5,(h+19)*len(batch)),(18,17,16))
    draw=ImageDraw.Draw(sheet)
    for row,q in enumerate(batch):
        folder=root/mode/q['id']
        record=json.loads((folder/'shot.json').read_text())
        n=record['settings']['n']
        seconds=record['settings']['at']/24
        for j,k in enumerate([0,n//4,n//2,n*3//4,n-1]):
            im=Image.open(folder/f'{k:04d}.jpg')
            im.draft('RGB',(w,h))
            y=(h+19)*row
            sheet.paste(im.resize((w,h),Image.Resampling.LANCZOS),(w*j,y+18))
            draw.text((w*j+5,y+1),f"{q['id']}     {seconds+k/24:.2f} s    f{k}",(215,223,224),font=fnt)
    sheet.save(root/f'{mode}-{i//7}.jpg',quality=92)
