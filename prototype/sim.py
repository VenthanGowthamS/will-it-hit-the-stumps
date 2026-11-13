import math
G=9.81; RHO=1.2; M=0.160; R=0.036; CD=0.45; E=0.55; KH=0.85; KS=0.20
L=20.12; XR=1.22; ST_H=0.711; ST_W=0.2286
def sim(speed_kmh, elev_deg, line_deg, spin_rpm, h=2.1, y0=0.0, dt=0.001, drag=True, bounce=True):
    v=speed_kmh/3.6; a=math.radians(elev_deg); b=math.radians(line_deg)
    x,y,z=XR,y0,h; vx=v*math.cos(a)*math.cos(b); vy=v*math.cos(a)*math.sin(b); vz=v*math.sin(a)
    k=0.5*RHO*CD*math.pi*R*R/M if drag else 0.0
    t=0; pitch=None; bounces=0
    def acc(vx,vy,vz):
        s=math.sqrt(vx*vx+vy*vy+vz*vz); return (-k*s*vx,-k*s*vy,-G-k*s*vz)
    while x<L and t<5:
        # RK4
        def f(s):
            px,py,pz,ux,uy,uz=s; ax,ay,az=acc(ux,uy,uz); return (ux,uy,uz,ax,ay,az)
        s=(x,y,z,vx,vy,vz)
        k1=f(s); k2=f(tuple(s[i]+0.5*dt*k1[i] for i in range(6))); k3=f(tuple(s[i]+0.5*dt*k2[i] for i in range(6))); k4=f(tuple(s[i]+dt*k3[i] for i in range(6)))
        n=tuple(s[i]+dt/6*(k1[i]+2*k2[i]+2*k3[i]+k4[i]) for i in range(6))
        if n[2]<R and n[5]<0 and bounce:
            fr=(z-R)/(z-n[2]) if z!=n[2] else 0
            x+=fr*(n[0]-x); y+=fr*(n[1]-y); z=R; t+=fr*dt
            vx,vy,vz=n[3],n[4],n[5]
            if pitch is None: pitch=(x,y)
            bounces+=1
            vz=-E*vz; vx*=KH; vy=vy*KH+KS*(spin_rpm*2*math.pi/60)*R
            if bounces>3: break
            continue
        if n[0]>=L:
            fr=(L-x)/(n[0]-x); y+=fr*(n[1]-y); z+=fr*(n[2]-z); t+=fr*dt; x=L
            vx,vy,vz=n[3],n[4],n[5]; break
        x,y,z,vx,vy,vz=n; t+=dt
    hit = x>=L and abs(y)<=ST_W/2+R and (z-R)<=ST_H and z>=R-1e-9
    return dict(t=round(t,3), pitch_x=None if pitch is None else round(L-pitch[0],2), y=round(y,3), z=round(z,3), speed_end=round(math.sqrt(vx*vx+vy*vy+vz*vz)*3.6,1), hit=hit, bounces=bounces)
cases={
 "fast good length 140, -6deg":(140,-6,0,0),
 "fast yorker 140, -3.4deg":(140,-3.4,0,0),
 "fast short 140, -9deg":(140,-9,0,0),
 "fast full toss 140, -1deg":(140,-1,0,0),
 "wide line 140,-6, 1.5deg":(140,-6,1.5,0),
 "medium 120,-5":(120,-5,0,0),
 "spin 85,+2 0rpm":(85,2,0,0),
 "spin 85,+2 2000rpm":(85,2,0,2000),
 "spin 85,+2 line -1.5 2000rpm":(85,2,-1.5,2000),
 "spin 85,+2 -2000rpm":(85,2,0,-2000),
}
for n,c in cases.items(): print(n, sim(*c))
# checks
r=sim(140,-6,0,0,dt=0.001); r2=sim(140,-6,0,0,dt=0.0005); print("dt conv z diff mm", abs(r['z']-r2['z'])*1000)
# analytic no-drag no-bounce: full toss
v=140/3.6; a=math.radians(-1); T=(L-XR)/(v*math.cos(a)); zz=2.1+v*math.sin(a)*T-0.5*G*T*T
print("analytic",round(T,3),round(zz,3), sim(140,-1,0,0,drag=False))
# cost
runs=1000; tin=1600; tout=800
print("gemini 3.5 flash-lite cost per run", tin*0.30/1e6+tout*2.5/1e6, "per 1000", runs*(tin*0.30/1e6+tout*2.5/1e6))
print("gemini 3.8 flash per 1000", runs*(tin*0.75/1e6+tout*3.75/1e6))
# cloud run: 1 vCPU 512MiB, 5 s per run
print("free runs by cpu", 180000/5, "mem GiB-s per run", 0.5*5, "free runs by mem", 360000/2.5)
