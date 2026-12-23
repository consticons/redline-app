# Own test plan as a PDF with real vectors: python3 lube-oil.py ../lube-oil.pdf (needs reportlab)
import sys
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A3, landscape
c=canvas.Canvas(sys.argv[1],pagesize=landscape(A3),pageCompression=1,invariant=1)
W,H=landscape(A3); c.setTitle('Lube oil supply'); c.setAuthor(''); 
c.translate(0,H); c.scale(1,-1)
def text(x,y,s,h=9,a='m',b=False):
    c.saveState();c.translate(x,y);c.scale(1,-1);c.setFont('Helvetica-Bold' if b else 'Helvetica',h)
    {'m':c.drawCentredString,'l':c.drawString,'r':c.drawRightString}[a](0,0,s);c.restoreState()
def poly(pts,close=False,fill=0,stroke=1):
    p=c.beginPath();p.moveTo(*pts[0]);[p.lineTo(*q) for q in pts[1:]]
    if close:p.close()
    c.drawPath(p,stroke=stroke,fill=fill)
def pipe(*pts,w=1.8): c.setLineWidth(w);poly(pts);c.setLineWidth(1)
def arrow(x,y,d):
    p={'r':[(0,0),(-10,-3.5),(-10,3.5)],'l':[(0,0),(10,-3.5),(10,3.5)],'u':[(0,0),(-3.5,10),(3.5,10)],'d':[(0,0),(-3.5,-10),(3.5,-10)]}[d]
    poly([(x+a,y+b) for a,b in p],True,1,0)
def valve(x,y,control=False,v=False):
    c.setFillGray(1)
    if v: poly([(x-5,y-8),(x+5,y-8),(x,y)],True,1);poly([(x-5,y+8),(x+5,y+8),(x,y)],True,1)
    else: poly([(x-8,y-5),(x-8,y+5),(x,y)],True,1);poly([(x+8,y-5),(x+8,y+5),(x,y)],True,1)
    c.setFillGray(0)
    if control and v: poly([(x,y),(x-12,y)]); c.circle(x-17,y,5,stroke=1,fill=0)
    elif control: poly([(x,y),(x,y-12)]); c.circle(x,y-17,5,stroke=1,fill=0)
def pump(x,y): c.circle(x,y,18); poly([(x-12.5,y-12.5),(x+18,y),(x-12.5,y+12.5)])
c.setLineWidth(1); c.rect(14,14,W-28,H-28); c.setLineWidth(1.6); c.rect(28,28,W-56,H-56); c.setLineWidth(1)
# title block
x,y=W-28-300,H-28-60
c.rect(x,y,300,60);poly([(x,y+32),(x+300,y+32)]);poly([(x+110,y+32),(x+110,y+60)]);poly([(x+210,y+32),(x+210,y+60)])
text(x+150,y+21,'Lube oil supply',14,b=True);text(x+55,y+50,'LO-600');text(x+160,y+50,'Rev. B');text(x+255,y+50,'Sheet 1 / 1')
# oil tank, wide, rounded ends
c.roundRect(120,420,190,80,38);text(215,455,'V-601',11,b=True);text(215,470,'Oil reservoir')
pump(420,560);text(420,592,'P-602A',11,b=True);text(420,604,'Main oil pump')
pump(420,680);text(420,712,'P-602B',11,b=True);text(420,724,'Auxiliary oil pump')
c.rect(590,520,60,80);c.setDash(4,3);poly([(590,520),(650,600)]);c.setDash();text(620,615,'F-603',11,b=True);text(620,627,'Duplex filter')
c.circle(800,560,34);poly([(800,594),(800,578),(786,568),(814,552),(800,542),(800,526)]);text(845,600,'E-604',11,'l',True);text(845,612,'Oil cooler',9,'l')
c.rect(980,300,130,90);text(1045,340,'K-605',11,b=True);text(1045,354,'Turbo compressor')
pipe((215,500),(215,560),(402,560));arrow(330,560,'r');text(300,553,'O-1  6"')
pipe((280,560),(280,680),(402,680));arrow(400,680,'r');text(340,673,'O-2  6"')
pipe((438,560),(590,560));arrow(588,560,'r');text(545,553,'O-3  4"');valve(480,560)
pipe((438,680),(520,680),(520,560));arrow(520,600,'u');text(478,673,'O-4  4"');valve(480,680)
c.circle(520,560,2.5,stroke=0,fill=1);c.circle(280,560,2.5,stroke=0,fill=1)
pipe((650,560),(766,560));arrow(764,560,'r');text(705,553,'O-5  4"')
pipe((834,560),(1045,560),(1045,390));arrow(1045,392,'u');text(930,553,'O-6  4"');valve(1045,470,True,True);text(1078,474,'PV-606',9)
pipe((980,345),(215,345),(215,420));arrow(215,418,'d');text(600,338,'O-7  6"')
pipe((800,760),(800,594),w=1);arrow(800,600,'u');text(800,772,'Cooling water')
pipe((800,526),(800,430),w=1);arrow(800,432,'u');text(800,422,'Cooling water return')
c.setLineWidth(.7);c.circle(960,470,15);poly([(945,470),(975,470)]);text(960,466,'PIC',8);text(960,480,'606',8);c.setDash(3,2);poly([(975,470),(1021,470)]);c.setDash()
c.showPage();c.save()
