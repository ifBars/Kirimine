"""Floor, driver footwell, transmission tunnel and manual controls."""
from kaido.kit import *


def boot(room):
    # The vinyl gaiter gathers at the lever, with irregular tucked folds.
    rows=[
       (.472,-.073,.071,.09,.005),
       (.479,-.070,.065,.081,.007),(.491,-.069,.058,.078,.009),
       (.496,-.063,.053,.071,.006),(.503,-.060,.059,.065,.008),
       (.514,-.052,.048,.06,.008),(.52,-.049,.034,.042,.009),
       (.525,-.049,.037,.048,.006),(.537,-.047,.034,.041,.007),
       (.556,-.043,.021,.024,.002),(.564,-.041,.019,.021,.002)]
    def point(i,theta):
        y,z,a,b,w=rows[i]
        l=.6*sin(7*theta+i*.35)+.38*sin(4*theta-i*.27)+.45*cos(theta+1.6)
        def shape(t):return copysign(abs(t)**.714,t)
        return (-.024+(a+w*l)*shape(cos(theta)),y+.46*w*l,z+(b+w*l)*shape(sin(theta)))
    loft('Gathered leather boot',room,cabin,[[point(i,j*tau/28) for j in range(28)] for i in range(len(rows))],True,True)
    for a in [.803,2.373,4.01,5.414]:
        tube('Gaiter seam',room,cord,[point(i,a) for i in range(len(rows))],.00123,5)
    def at(x,y,z):return x-.024,.474+z,-.07-y
    frame('Gaiter retainer',room,trim,at,.155,.183,.038,
        [(.008,-.033),(.008,-.002),(.006,.003),(.002,.005),(-.001,.002),(-.002,-.008)],4)
    frame('Shifter trim',room,rotor,at,.156,.183,.037,[(.007,.001),(.005,.0039),(.004,.0045)],4)
    bar('Selector shaft',room,alloy,(-.024,.545,-.043),(-.024,.61,-.022),.012,16)
    bar('Shifter ferrule',room,trim,(-.024,.55,-.044),(-.024,.571,-.037),.022,16,.018)
    # Hand-stitched pear shaped knob. The upper cap is a steel gate insert.
    def knob(r,y,a):
        return -.024+r*cos(a),y,-.023+(y-.62)*.156+r*.94*sin(a)
    shape=[(.013,.589),(.019,.591),(.026,.607),(.034,.618),(.036,.634),
           (.035,.644),(.03,.651),(.023,.654),(.018,.6545)]
    loft('Shift knob',room,cabin,[[knob(r,y,j*tau/24) for j in range(24)] for r,y in shape],True,True)
    for a in [.9,2.25]:
        tube('Selector seam',room,cord,[knob(r,y,a) for r,y in shape],.00082,4)
    bar('Shift top',room,trim,(-.024,.65,-.018),(-.024,.655,-.018),.019,22)
    ring('Shift ring',room,rotor,(-.024,.654,-.018),.0185,.001,1,24,5)
    engraving=[((-.034,.6556,-.018),(-.014,.6556,-.018))]
    for dx in [-.01,0,.01]:
        engraving.append(((-.024+dx,.6556,-.028),(-.024+dx,.6556,-.008)))
    strokes('Six speed gate',room,rotor,engraving,.00076)


def handbrake(room):
    cx=.097
    p=lambda t:(cx,.458+.122*t,.312-.324*t)
    bar('Handbrake',room,gasket,p(.057),p(1.064),.016,14)
    for lo,hi,r,r1,m in [(.04,.498,.036,.021,cabin),(.488,.513,.023,.025,trim),
                           (.51,.55,.024,.022,rotor),(.54,1.03,.023,.022,cabin),
                           (1.03,1.072,.022,.016,trim),(1.069,1.111,.012,.011,alloy)]:
        bar('Parking brake grip',room,m,p(lo),p(hi),r,16,r1)
    for sign in SIDES:
        embroidery('Brake grip seam',room,cord,[(x+sign*.016,y+.014,z+.005)
            for x,y,z in [p(.56+.461*i/12) for i in range(13)]],.00071)


def pedal_set(room):
    for x,w in [(.185,.052),(.274,.052),(.389,.068),(.485,.051)]:
        tall=x>.45 or x<.2
        height=.119 if tall else .071
        y=.371 if tall else .412
        z=-.588+(.025 if x>.26 else -.055)
        if x>.2:
            tube('Pedal arm',room,trim,[(x+.021,.553,-.622),(x,y+.049,z-.025),(x,y,z)],.009,6)
        pad('Pedal',room,gasket,(x,y,z),w+.007,height+.008,.019,.006,(-.36,0,0))
        pad('Pedal plate',room,rotor,(x,y+.004,z+.009),w,height,.006,.002,(-.36,0,0))
        for i in range(6 if tall else 4):
            d=i*.018-height*.5+.014
            pad('Pedal grip',room,gasket,(x,y+d+.005,z+.014-.381*d),w*.749,.007,.003,.00094,(-.36,0,0))


def make_console(room):
    # Stop inside the wheel tubs, even at full steering lock.
    pad('Carpet',room,gasket,(0,.249,0),1.528,.075,1.762,.023,steps=2)
    pad('Firewall',room,trim,(0,.483,-.766),1.519,.455,.152,.038,(-.16,0,0))
    for s in SIDES:
        x=s*.389
        at=lambda u,v,w:(x+u,.293+w,-.213-v)
        frame('Fitted mat',room,fabric,at,.485,.778,.055,
           [(.006,-.008),(.002,.003),(-.008,.004),(-.013,.003)],4,True)
        frame('Carpet piping',room,cabin,at,.485,.778,.055,
           [(0,.001),(-.001,.004),(-.006,.004),(-.01,.003)],4)
        strokes('Heel grip',room,gasket,[
            ((x-.126,.2978,-.466+j*.012),(x+.123,.2978,-.466+j*.012)) for j in range(17)],.0026,4)
        pad('Seat rail',room,trim,(x,.31,.203),.436,.048,.647,.02)
    stations=[(-.708,.506,.323),(-.419,.489,.314),(-.323,.474,.302),(-.262,.467,.298),
           (-.177,.468,.287),(-.096,.464,.282),(.054,.463,.277),(.179,.461,.258),
           (.362,.459,.25),(.541,.423,.218),(.764,.367,.175)]
    loft('Transmission tunnel',room,cabin,[[ (x,.24+(h-.24)*.5+y,z) for x,y in contour(w,h-.24,.039,5)]
                                    for z,h,w in stations],True)
    for side in SIDES:
        tube('Tunnel joint',room,trim,[(side*(w*.5-.005),h-.021,z) for z,h,w in stations],.0024)
    pad('Rear armrest',room,cabin,(-.021,.5,.365),.171,.102,.329,.042,(-.079,0,0),3)
    pad('Storage latch',room,trim,(-.021,.504,.199),.075,.024,.029,.009)
    pad('Storage bin',room,gap,(-.043,.463,.116),.148,.013,.137,.006,steps=2)
    for j in range(8):
        pad('Tray rib',room,gasket,(-.043,.471,.066+j*.014),.129,.004,.007,.001)
    for x in [-.093,.011,.079]:
        pad('Console switch',room,trim,(x,.473,-.228),.044,.021,.039,.006,(.104,0,0),2)
        pad('Button marker',room,night_panel,(x,.484,-.228),.012,.001,.004,0,(.104,0,0))
    pad('Triangle switch',room,cord,(-.044,.473,-.228),.044,.021,.039,.006,(.104,0,0),2)
    tube('Hazard mark',room,rotor,[(-.044,.486,-.239),(-.034,.4835,-.219),(-.054,.4835,-.219)],.001,4,True)
    boot(room)
    handbrake(room)
    pedal_set(room)
