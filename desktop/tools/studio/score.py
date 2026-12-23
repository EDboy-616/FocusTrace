"""HourInk / Warm studio, a continuous 24-bar cue with timed interaction sounds.
Run python score.py using Python, NumPy and SciPy. No samples or third party audio.
Writes build/score.wav. All clocks in seconds. 120 BPM.
"""
from pathlib import Path
import wave
import numpy as np
from scipy import signal
from scipy.ndimage import maximum_filter1d, uniform_filter1d

SR=48000
D=48
N=SR*D
rng=np.random.default_rng(216118)
stems={name:np.zeros((N,2)) for name in ('rhythm','bass','keys','melody','ui','air','verb')}
DOWNS=(1.50,8.,15.,17.50,22.50,25.50,30.50,33.50,38.)
CLICKS=(*DOWNS,42.50)

def clock(d):return np.arange(round(SR*d))/SR
def hz(n):return 440*2.**((n-69)/12.)
def sin(x):return np.sin(2*np.pi*x)
def env(t,a,k,r=.035):return -np.expm1(-t/a)*np.exp(-t/k)*np.minimum(1.,(t[-1]-t)/r)
def filt(x,lo,hi,n=2):
    for f,k in ((lo,'highpass'),(hi,'lowpass')):
        if f:x=signal.sosfilt(signal.butter(n,f,fs=SR,btype=k,output='sos'),x,axis=0)
    return x
def fuzz(t,lo,hi):
    x=filt(rng.standard_normal(len(t)),lo,hi)
    return x/max(.00001,np.std(x))
def place(bus,at,w,v,p=0,reverb=.12):
    k=round(at*SR)
    lo=max(0,-k)
    hi=min(N-k,len(w))
    if hi<=lo:return
    if not np.isscalar(p):p=p[lo:hi]
    a=(p+1)*np.pi/4
    x=w[lo:hi]*v
    out=np.column_stack((x*np.cos(a),x*np.sin(a)))
    span=slice(k+lo,k+hi)
    stems[bus][span]+=out
    if reverb:stems['verb'][span]+=out*reverb
def human(ms=4):return rng.uniform(-ms,ms)/1000

# Soft rhythm section and thumbed electric bass
def drum(at,v=.635):
    t=clock(.44)
    p=57*t+2.25*(1-np.exp(-t/.029))+.328*(1-np.exp(-t/.003))
    x=sin(p)+.266*sin(2*p+.024)*np.exp(-t/.074)+.08*sin(3*p+.042)
    s=np.tanh(1.43*x)*env(t,.00198,.108)
    s+=fuzz(t,460,2500)*env(t,.0007,.0044)*.119
    place('rhythm',at,s,v,0,.04)
def rim(at,v=.31,p=-.12):
    t=clock(.246)
    x=sin(214*t+.52*(1-np.exp(-t/.006)))*env(t,.00072,.026)
    x+=.645*sin(489*t+.032)*env(t,.0006,.021)
    x+=.32*sin(902*t)*env(t,.00037,.0093)
    x+=fuzz(t,1100,5140)*(.47*env(t,.0007,.021)+.117*env(t,.008,.043))
    x+=fuzz(t,4200,8800)*env(t,.00046,.013)*.173
    place('rhythm',at,np.tanh(x),v,p,.26)
    place('rhythm',at+.009,fuzz(t,900,3600)*env(t,.0016,.019),v*.19,.39,.3)
def shake(at,v=.056,p=.48,d=.027):
    t=clock(.172)
    x=fuzz(t,5500,12300)*env(t,.0034,d)
    x+=fuzz(t,3180,7530)*env(t,.002,.013)*.38
    place('rhythm',at,x,v,p,.18)
def bass(at,n,d,v=.389,glide=0):
    t=clock(d)
    f=hz(n)
    p=f*t+.061*(1-np.exp(-t/.023))+glide*f*.029*(1-np.exp(-t/.029))
    x=sin(p)+.419*sin(2*p+.059)*np.exp(-t*3.17)+.199*sin(3*p+.028)*np.exp(-t*8)
    x+=.089*sin(4*p)*np.exp(-t*10)+.057*fuzz(t,340,1450)*np.exp(-t/.016)
    x=np.tanh(1.34*x)*env(t,.00386,.332,.053)
    place('bass',at,x,v,0,.028)

# A rounded piano supports a struck rosewood melody. Partial decay matters more than attack.
def tine(at,n,d,v=.136,p=.1,send=.39):
    t=clock(d)
    f=hz(n)
    a=f*t+.011*sin(4.27*t)
    x=sin(a+.084*sin(a*2.001)*np.exp(-t/.22))
    x+=.216*sin(a*2.003+.08)*np.exp(-t/.41)+.153*sin(3.01*a)*np.exp(-t/.115)
    x+=.086*sin(a*4.063)*np.exp(-t/.083)
    x=x*env(t,.005,.554,.143)
    place('keys',at,x,v,p,send)
def bed(at,ch,d,v):
    t=clock(d)
    e=(1-np.exp(-t/.163))*np.minimum(1,(t[-1]-t)/.546)**1.3
    for j,n in enumerate(ch):
        p=(-1)**j*.61
        f=hz(n)
        a=f*t+.017*sin(.89*t+.13*j)
        for q in [-1,1]:
            z=a*(1+q*.0024)
            x=(sin(z)+.196*sin(2*z)+.107*sin(3*z))*e
            place('keys',at,x,v, p*q,.57)
def mute(at,ch,v=.078,p=.4):
    t=clock(.178)
    for j,n in enumerate(ch):
        a=hz(n)*(t-.00063*(1-np.exp(-t/.016)))
        x=sin(a)+.45*sin(2*a)*np.exp(-t/.056)+.239*sin(3*a)*np.exp(-t/.031)
        x+=fuzz(t,550,3910)*.127*np.exp(-t/.016)
        x=np.tanh(1.123*x)*env(t,.00104,.046)
        place('keys',at+.004*j,x,v,p,.251)
def wood(at,n,v=.239,p=0,d=.644,light=False,ui=False):
    t=clock(d)
    a=hz(n)*t+.016*(1-np.exp(-t/.008))
    k=.191*(.74 if light else 1)
    x=sin(a)*env(t,.0013,k,.074)
    x+=.125*sin(2.001*a)*env(t,.00113,.061)
    x+=(.15 if light else .224)*sin(3.988*a)*env(t,.00057,.046)
    x+=.073*sin(7.38*a)*env(t,.00064,.022)
    x+=.21*fuzz(t,390,4200)*env(t,.00062,.005)
    place('ui' if ui else 'melody',at,x,v,p,.438)
def glint(at,n,v=.114,p=.33,d=.987):
    t=clock(d)
    a=hz(n)*t
    x=sin(a+.032*sin(a*1.65))+.18*sin(a*2.014)*np.exp(-t/.143)
    x*=env(t,.003,.269,.137)
    place('ui',at,x,v,p,.716)
    place('ui',at+.168,x,v*.183,-p,.72)

# Tactile UI, one short mechanical downstroke and a lighter release 110 ms later.
def snap(at,v=.385,p=0,high=False):
    t=clock(.112)
    f=835 if high else 548
    x=sin(f*t+.031)*env(t,.00023,.011)
    x+=.697*sin(f*2.21*t)*env(t,.000222,.0089)
    x+=.512*sin(f*4.12*t+.01)*env(t,.000145,.0057)
    x+=.824*fuzz(t,1450,7640)*env(t,.00014,.0038)
    x+=.408*sin(f*.36*t)*env(t,.00034,.018)
    place('ui',at,np.tanh(x),v,p,.13)
    place('ui',at+.0063,fuzz(t,1250,5300)*env(t,.00034,.0032),v*.235,-p,.117)
def pop(at,n,v=.235,p=0,small=False):
    t=clock(.295)
    f=hz(n)
    # Fast rise, rounded overshoot, then a lightly damped return.
    q=f*t-.0106*f*(1-np.exp(-t/.016))+.131*sin(16.7*t)*np.exp(-t/.064)
    x=(sin(q)+.266*sin(2*q)*np.exp(-t/.077)+.081*sin(3*q)*np.exp(-t/.026))
    x*=env(t,.00147,.044 if small else .069)
    place('ui',at,x,v,p,.218)
    place('ui',at+.069,x,v*.105,-p*.65,.24)
def click(at,n,p):
    snap(at,.51,p)
    snap(at+.11,.281,p,True)
    pop(at+.112,n,.243,p*.78)
def breathe(at,d,v=.044,p=1):
    # Close air from a short movement, deliberately devoid of sub-bass.
    t=clock(d);q=t/d
    e=np.sin(np.pi*q)**2.82
    x=(fuzz(t,240,960)*.612+fuzz(t,970,3220)*.379+fuzz(t,3140,6900)*.127)*e
    place('air',at,x,v*.796,p*.69*(2*q-1),.32)
def paper(at,p):
    t=clock(.328);q=t/.328
    x=fuzz(t,330,890)*.396+fuzz(t,1120,3420)*.46+fuzz(t,2400,7700)*.271
    x*=np.sin(np.pi*q)**2.62*(.76+.24*sin(2*q+1.16*q*q))
    place('ui',at,x,.093,p*.73*(2*q-1),.192)
    for j in range(3):
        place('ui',at+.069+j*.053,fuzz(t,1460,7100)*env(t,.0024,.019),.027,p*(.27-j*.29),.162)
def turn(at,notes,side):
    t=clock(.81)
    swing=sin(t/.93-.173)
    w=fuzz(t,620,2300)*np.sin(np.pi*t/.81)**2.26
    place('air',at,w,.019,side*swing*.7,.22)
    for j,n in enumerate(notes):
        glint(at+.121+j*.092,n,.077-j*.008,side*(-.52+j*.323),.571)
def lock(at):
    # Damped pin, detent, brass resonance.
    t=clock(.32)
    snap(at,.43,.04)
    x=sin(163*t+.136*(1-np.exp(-t/.016)))*env(t,.00033,.049)
    x+=.58*sin(491*t)*env(t,.00043,.046)+.37*sin(1231*t)*env(t,.00041,.029)
    x+=.56*fuzz(t,900,4530)*env(t,.00024,.007)
    place('ui',at+.014,x,.335,0,.28)
    snap(at+.11,.249,.06,True)
    glint(at+.118,74,.176,.12,.681)
    glint(at+.174,81,.109,-.16,.69)

# G major, successive inversions with one returning D–B–A–G figure.
G=(31,[55,59,62,69])
D=(38,[54,57,62,64])
Em=(40,[55,59,62,66])
C=(36,[55,59,62,64])
Am=(33,[55,57,60,64])
Bm=(35,[54,57,59,62])
CHANGES=[G,D,Em,C,G,D,Am,D,G,C,Em,Bm,C,D,Em,C,Am,D,G,D,Em,C,G,G]
FOUR=[(0,74),(.386,71),(.752,69),(1.125,67)]
MELODY=[
    FOUR,
    [(0,69),(.508,74),(.875,76),(1.264,74)],
    [(0,71)],
    [(0,72),(.387,71),(.756,67),(1.262,64),(1.754,67)],
    [(1.251,71),(1.632,74)],
    [(0,76),(.638,74),(.884,69),(1.264,66)],
    [(0,69),(.382,72),(.747,76),(1.262,79),(1.757,76)],
    [(0,74),(.392,69)],
    FOUR,
    [(0,72),(.511,71),(.878,67),(1.245,64)],
    [(0,71),(.394,74),(.759,76),(1.491,79)],
    [(0,78),(1.264,74),(1.749,71)],
    [(0,72),(.384,71),(.758,67)],
    [(.511,69),(.887,74),(1.267,76),(1.631,74)],
    [(0,71),(.387,67),(.758,64),(1.252,67),(1.753,71)],
    [(0,72),(1.267,67),(1.756,64)],
    [(0,64),(.392,67),(.759,69)],
    [(.517,66),(.896,69),(1.262,74)],
    FOUR,
    [(1.242,69),(1.632,74)],
    [(0,76),(.387,74),(.751,71),(1.26,67),(1.75,71)],
    [(0,72),(1.25,71),(1.61,69)],
    [(0,74),(.388,71),(.758,69),(1.211,67)],
    []
]
def near(a,period=.19):
    return any(abs(a-click)<period for click in CLICKS)
def groove(i):
    at=2*i
    root,ch=CHANGES[i]
    # Leave the downstrokes unmasked, including where a beat is displaced.
    warm= i in [0,1,14,15,16,21,22]
    level=.81 if warm else 1.
    if i==22:level=.66
    for j,off in enumerate([0,.763,1.248] if i%2==0 else [0,.881,1.25]):
        if i==22 and j>0:continue
        if i==0 and j==2:continue
        t=at+off
        strength=[.72,.51,.377][j]*level
        if near(t,.135):strength*=.23
        drum(t,strength)
    for j in range(2):
        t=at+j+.5
        if not near(t,.09) and i<22 and not (i==2 or i in [4,19] and j==0):
            rim(t+.006+human(),level*.288)
        if not near(t+.38) and i%3==1 and i<21:
            rim(t+.375+human(),.059,.28)
    if i<22:
        for k in range(8):
            t=at+k*.25+.012*(k%2)+human()
            if near(t,.101):continue
            if warm and k%2==0:continue
            v=[.047,.084,.037,.064][k%4]
            shake(t,v*level*rng.uniform(.85,1.07),.32 if k%2 else -.39,.03 if k%4==1 else .017)
            if not warm and k in (3,6):
                shake(t+.131,.031,-.43,.013)
    # Bass anticipates the next voicing every two bars.
    if i==22:
        bass(at,root,1.83,.454)
    else:
        line=[(0,0,.537),(.763,7,.243),(1.138,12,.298),(1.644,7,.234)]
        if i%2:
            nxt=CHANGES[i+1][0]
            line=[(0,0,.709),(.887,7,.197),(1.247,0,.312),(1.762,nxt-root+2,.174)]
        for off,interval,d in line:
            t=at+off
            if near(t,.177) and off!=0:continue
            if i==0 and off>1.1:continue
            v=.41 if not off else (.308 if interval==0 else .248)
            if i==2 and off>.5:v*=.78
            bass(t+.008,root+interval,d,v*level*(.62 if near(t,.14) else 1.),-.08 if off else .033)
    # Four voices, lightly staggered, with irregular syncopated pick-ups.
    for k,n in enumerate(ch):
        tine(at+.006*k,n,1.932 if i<22 else 2.74,.123+.007*(k==1),(-1)**k*(.47-.036*k))
    if i not in (0,2,4,19,22):
        for j,off in enumerate([.636,1.394] if i%2 else [.38,1.267]):
            if not near(at+off,.172):
                mute(at+off+human(),ch[1:],.074 if not warm else .052,.51*(-1)**j)
    if i in (0,1,6,7,8,10,11,12,13,17,18,19,20,21,22):
        bed(at-.057,ch,2.391 if i<22 else 3.56,.029 if i not in (10,11,12,13,22) else .039)
    if i not in (2,4,19,22) and not near(at+1.054):
        for j,n in enumerate(ch[:3]):
            tine(at+1.061+.007*j,n,.741,.073,(-1)**j*.31)
    for j,(off,n) in enumerate(MELODY[i]):
        v=(.224 if j%2 else .263)*rng.uniform(.947,1.032)
        wood(at+off+human(1.85),n,v,(-1)**j*.175,.647 if i!=22 else .873)
        if i in (0,8,18,22) and j in [0,3]:
            glint(at+off+.021,n+12,.066,.229*(-1)**j)
        if i in (6,10,13,17,20) and j in (0,2):
            wood(at+off+.378,n-12,.082,.43,.48,True)
def interactions():
    # Marks follow animation keyframes, independent of instrumental micro-timing.
    for t,n,p in zip(DOWNS,[62,59,62,67,66,64,60,64,62],[.06,-.19,.1,-.14,.17,-.17,-.12,.11,.04]):
        click(t,n,p)
    # Cat, monogram, rising tiles and selected app.
    breathe(.299,.922,.044,-1)
    glint(.079,86,.079,-.21)
    glint(1.803,81,.096,.26)
    wood(2,62,.184,-.13,.583,False,True)
    glint(2.04,78,.141,.15)
    breathe(3.736,.583,.057)
    for start,notes in [(4.5,[52,55,59,62,67]),(8.25,[55,59,62,67])]:
        for j,n in enumerate(notes):
            t=start+j*.25
            p=-.45+j*.217
            pop(t,n,.321-j*.012,p,True)
            wood(t+.009,n+12,.19,p,.351,True,True)
    breathe(7.88,.54,.029,-1)
    breathe(11.728,.59,.046,1)
    # A pair of waterline responses, pitched to the current harmony.
    for t,notes,side in [(15.,[66,69,74],-1),(17.50,[71,74,79],1)]:
        breathe(t+.071,.432,.044,side)
        for j,n in enumerate(notes):
            pop(t+.217+j*.082,n,.119-j*.018,side*(j*.21-.3),True)
        glint(t+.419,notes[-1],.081,-.321*side,.57)
    # Gently orbiting highlights in the stars.
    breathe(19.78,.611,.045,-1)
    turn(22.5,[71,74,78,83],1)
    turn(25.5,[67,71,76,79],-1)
    # Paper handling.
    paper(27.81,1)
    paper(30.586,-1)
    paper(33.585,1)
    # Four cards, tactile lock and signature.
    breathe(35.7,.577,.049,1)
    breathe(38.054,.967,.041,1)
    for j,n in enumerate([54,57,62,66]):
        at=38.25+j*.25
        p=-.51+j*.34
        pop(at,n,.237,p)
        wood(at+.011,n+12,.185,p,.44,True,True)
        snap(at,.162,p,True)
    lock(42.50)
    breathe(43.732,.572,.046,-1)
    for j,n in enumerate([67,74,79,83]):
        glint(44.02+j*.078,n,.094-j*.009,(-1)**j*.28,1.389)
    for j,n in enumerate([55,59,62,69]):
        tine(45.211+.016*j,n,2.582,.137,(-1)**j*.291,.57)
    glint(45.242,79,.138,.2,2.042)

def loudness(x):
    # K weighting and overlapping 400 ms blocks. Gate inaudible/intentionally silent tails.
    a=signal.lfilter([1.53512485958697,-2.69169618940638,1.19839281085285],[1,-1.69065929318241,.73248077421585],x,axis=0)
    a=signal.lfilter([1,-2,1],[1,-1.99004745483398,.99007225036621],a,axis=0)
    e=np.sum(a*a,axis=1).reshape(-1,SR//10).mean(1)
    e=np.convolve(e,np.ones(4)/4,'valid')
    e=e[e>10**((-70+.691)/10)]
    return -.691+10*np.log10(e[e>e.mean()*.1].mean())


def master():
    # Small diffuse room with two early reflections, no long wash.
    verb=np.zeros((N,2))
    for j in range(2):
        t=clock(.994)
        ir=fuzz(t,260,5900)*env(t,.016,.139)
        ir/=np.linalg.norm(ir)
        send=.66*stems['verb'][:,j]+.34*stems['verb'][:,1-j]
        verb[:,j]=signal.fftconvolve(send,ir)[:N]*.392
        for ms,v in [(17+j*4,.113),(41-j*6,.076)]:
            k=round(SR*ms/1000)
            verb[k:,j]+=send[:-k]*v
    bed=stems['bass']+stems['rhythm']+stems['keys']+stems['melody']
    for at in CLICKS:
        window=clock(.416)
        lo=round((at-.064)*SR)
        envelope=np.interp(window,[0,.047,.08,.17,.23,.416],[1,.727,.69,.724,.82,1])
        bed[lo:lo+len(window)]*=envelope[:,None]
    mix=filt(bed+stems['air']+stems['ui']+verb,27,17200)
    mix[:151]*=np.linspace(0,1,151)[:,None]
    fade=round(SR*.943)
    mix[-fade:]*=np.cos(np.linspace(0,np.pi/2,fade))[:,None]**2
    rms=np.sqrt(np.maximum(1e-12,uniform_filter1d((mix**2).mean(1),round(SR*.128))))
    mix*=np.maximum(1,rms/.131)[:,None]**-.292
    for j in range(3):
        mix*=10**((-15.52-loudness(mix))/20)
        peak=maximum_filter1d(np.max(np.abs(mix),axis=1),round(SR*.049))
        gain=np.minimum(1,.796/np.maximum(1e-6,peak))
        mix*=uniform_filter1d(gain,round(SR*.027))[:,None]
    print('LUFS',round(loudness(mix),2),'peak',round(20*np.log10(np.abs(mix).max()),2))
    pcm=np.round(mix*32767+rng.uniform(-.5,.5,mix.shape)+rng.uniform(-.5,.5,mix.shape)).astype('<i2')
    build = Path(__file__).resolve().parent / 'build'
    build.mkdir(exist_ok=True)
    with wave.open(str(build / 'score.wav'),'wb') as output:
        output.setparams((2,2,SR,N,'NONE','not compressed'))
        output.writeframes(pcm.tobytes())

if __name__=='__main__':
    for i in range(23):groove(i)
    interactions()
    master()
