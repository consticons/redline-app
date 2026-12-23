# Own test plan on a turned PDF page: python3 resin-turned.py ../resin-turned.pdf (needs reportlab)
# Slanted lines, a crossing without a connection, the tag P-3 twice, an agitator with a motor.
import math, sys
from reportlab.pdfgen import canvas
c=canvas.Canvas(sys.argv[1],pagesize=(842,595),invariant=1); c.setPageRotation(90)
c.translate(595,0); c.rotate(90) # drawing space 842 x 595, y up
def t(x,y,s,h=9): c.setFont('Courier',h); c.drawCentredString(x,y,s)
def pp(*p,w=1.1,arrow=True):
    c.setLineWidth(w); q=c.beginPath(); q.moveTo(*p[0]); [q.lineTo(*r) for r in p[1:]]; c.drawPath(q)
    if arrow:
        (x0,y0),(x1,y1)=p[-2:]; L=math.hypot(x1-x0,y1-y0); ux,uy=(x1-x0)/L,(y1-y0)/L; q=c.beginPath(); q.moveTo(x1,y1); q.lineTo(x1-8*ux-2.6*uy,y1-8*uy+2.6*ux); q.lineTo(x1-8*ux+2.6*uy,y1-8*uy-2.6*ux); q.close(); c.drawPath(q,fill=1)
c.setLineWidth(.8); c.roundRect(60,380,70,110,12); t(95,440,'T-1'); t(95,428,'Resin',7); c.roundRect(60,180,70,110,12); t(95,240,'T-2'); t(95,228,'Hardener',7)
for y,n in [(435,'P-3'),(235,'P-4')]: c.circle(210,y,14); pp((203,y+12),(224,y),(203,y-12),w=.8,arrow=False); t(210,y-27,n)
pp((130,435),(196,435)); pp((130,235),(196,235)); pp((224,435),(390,300)); pp((224,235),(390,270)) # slanted
c.roundRect(390,230,90,110,20); t(435,262,'R-5'); t(435,250,'Mixer',7); c.setLineWidth(.8); c.line(435,370,435,290); c.line(415,290,455,290); c.circle(435,382,12); t(435,379,'M')
pp((480,285),(560,285),(560,420),(640,420)); c.setLineWidth(.8); c.rect(640,390,70,60); t(675,422,'F-6'); t(675,410,'Bag filter',7); pp((710,420),(800,420)); t(790,428,'Filling')
pp((435,230),(435,120),(675,120),(675,390),); t(550,126,'Flush') ; c.circle(620,285,14); t(620,258,'P-3'); pp((520,350),(520,285),arrow=False)
pp((560,285),(606,285)); pp((634,285),(740,285),(740,200)); t(740,190,'Sample')
c.save()
