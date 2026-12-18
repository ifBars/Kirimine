"""Drop-side box, rack and rear undertray."""
from kit import *
from chassis import REAR
from plate import plate,payload

def make_bed():
    p=group('Folding bed')
    block(p,'Load deck',WHITE,(0,.623,-.704),(1.38,.093,1.859),.009,2)
    for s in (-1,1):
        block(p,'Drop side',WHITE,(s*.678,.820,-.706),(.032,.308,1.86),.009,2)
        block(p,'Lip',WHITE,(s*.679,.978,-.706),(.044,.037,1.861),.006)
    block(p,'End gate',WHITE,(0,.817,-1.618),(1.349,.299,.033),.008)
    block(p,'End member',WHITE,(0,.512,-1.58),(1.341,.179,.093),.016)
    block(p,'Headboard',WHITE,(0,.827,.21),(1.344,.324,.028),.006)
    for s in (-1,1):
        boxbeam(p,'Rack upright',WHITE,(s*.636,.936,.216),(s*.57,1.67,.256),.034,.038,.004)
    block(p,'Rack crossmember',WHITE,(0,1.659,.25),(1.155,.033,.036),.004)
    if DRAFT:return
    # The top rim, stamped ribs and hold-down hooks follow the three separate
    # folding panels. Leave an open seam at each rear corner.
    block(p,'Tail roll',WHITE,(0,.979,-1.622),(1.344,.037,.044),.006)
    block(p,'Tail rib',RIM,(0,.707,-1.638),(1.312,.027,.014),.005)
    block(p,'Tail reveal',SEAM,(0,.664,-1.629),(1.327,.007,.019))
    block(p,'Scuffed lip',DECK,(0,1.0,-1.621),(1.318,.007,.029),.002)
    block(p,'Gate pressing',WHITE,(0,.857,-1.641),(1.181,.036,.018),.006)
    block(p,'Cab shield',WHITE,(0,1.092,.215),(1.273,.034,.035),.005)
    for i in range(-4,5):
        x=i*.137
        block(p,'Deck flute',DECK,(x,.669,-.763),(.035,.015,1.698),.005)
    for s in (-1,1):
        # Window protector and reversing work light are attached to the bed.
        boxbeam(p,'Window guard',WHITE,(s*.235,.947,.211),(s*.235,1.648,.251),.028,.023,.003)
        boxbeam(p,'Brace',WHITE,(s*.631,.964,.198),(s*.631,.728,.112),.033,.029,.003)
        for h in (1.164,1.559):
            block(p,'Rack tab',RIM,(s*(.602 if h<1.43 else .57),h,.233),(.089,.072,.052),.006)
            rod(p,'Rack bolt',DULL,(s*(.602 if h<1.43 else .57),h,.216),(s*(.602 if h<1.43 else .57),h,.197),.009,6)
        block(p,'Panel swage',WHITE,(s*.698,.825,-.704),(.022,.043,1.72),.009,steps=2)
        block(p,'Lower swage',RIM,(s*.693,.705,-.704),(.018,.028,1.808),.005)
        block(p,'Rub rail',DECK,(s*.679,.999,-.706),(.025,.006,1.835),.002)
        block(p,'Drop seam',SEAM,(s*.693,.666,-.708),(.014,.006,1.834))
        block(p,'Gate gap',SEAM,(s*.665,.832,-1.636),(.005,.317,.006))
        for j in range(6):
            z=.129-.326*j
            tube(p,'Tarp cleat',RIM,[(s*.687,.956,z),(s*.707,.932,z),(s*.72,.91,z),
                 (s*.726,.922,z)],.006,5,cap=True)
        for z in (.132,-.457,-.98,-1.505):
            rod(p,'Hinge roll',WHITE,(s*.699,.666,z-.049),(s*.699,.666,z+.049),.014,8)
            block(p,'Hinge ear',WHITE,(s*.692,.653,z),(.019,.079,.054),.003)
            diskX(p,'Fixing',DULL,s,.704,.629,z,.006,.006,6)
        for z in (.176,-1.59):
            block(p,'Lock plate',RIM,(s*.702,.899,z),(.018,.128,.066),.005)
            rod(p,'Hook pivot',DULL,(s*.708,.906,z-.021),(s*.708,.906,z+.021),.013,7)
            boxbeam(p,'Cam lever',WHITE,(s*.72,.91,z),(s*.717,.837,z+.031),.019,.019,.004)
            tube(p,'Locking bail',DULL,[(s*.71,.903,z-.016),(s*.72,.953,z-.016),
                  (s*.715,.958,z+.019),(s*.708,.906,z+.019)],.004,5)
        for x in (.145,.533):
            rod(p,'Tail hinge',WHITE,(s*x-.049,.666,-1.643),(s*x+.049,.666,-1.643),.014,8)
            block(p,'Hinge leaf',WHITE,(s*x,.639,-1.631),(.049,.068,.018),.003)
            rod(p,'Fixing',DULL,(s*x,.622,-1.639),(s*x,.622,-1.647),.006,6)
        # Bumper corner, combination lights and stamped mounting face.
        block(p,'Rubber stop',BLACK,(s*.647,.49,-1.606),(.078,.087,.064),.015,2)
        x=s*.446
        contour(p,'Rear light surround',SEAL,x,.536,-1.622,.317,.137,.019,.032,2)
        for i,(dx,w,col) in enumerate(((.099,.092,AMBER),(-.012,.118,STOP),(-.11,.068,PALE))):
            contour(p,'Combination lens',col,x+s*dx,.536,-1.645,w,.109,.008,.023,2)
            for j in range(4):
                block(p,'Lens rib',col,(x+s*dx,.497+j*.024,-1.657),(w-.009,.004,.003))
        contour(p,'Gate reflector',STOP,s*.554,.76,-1.64,.078,.04,.009,.014,2)
    block(p,'Work lamp',BLACK,(0,1.612,.235),(.14,.087,.062),.019,2)
    block(p,'Work lens',PALE,(0,1.612,.201),(.109,.057,.012),.005)
    for x in (-.201,.201):
        block(p,'Gate socket',BLACK,(x,.524,-1.628),(.051,.048,.018),.008)
    payload(p)
    plate(p,0,.514,-1.652,-1)
    block(p,'Plate lamp',BLACK,(0,.618,-1.659),(.102,.031,.065),.008)
    block(p,'Plate glass',PALE,(0,.603,-1.671),(.084,.011,.035),.004)

