"""Point-mass world model for one cricket delivery.

Axes (SI units): x along the pitch from the bowler's stumps (0) to the
batter's stumps (20.12 m), y sideways, z up. Ported from prototype/sim.py.

In flight:  a = -g z  -  (rho Cd A / 2m) |v| v      (RK4 integration)
At bounce:  vz <- -e vz,  vx <- kh vx,  vy <- kh vy + ks omega r
"""

from __future__ import annotations

import math
from dataclasses import dataclass, asdict, replace

G = 9.81
RHO = 1.2
MASS = 0.160
RADIUS = 0.036
PITCH_LENGTH = 20.12
RELEASE_X = 1.22
RELEASE_Z = 2.1
STUMPS_HEIGHT = 0.711
STUMPS_WIDTH = 0.2286
HALF_HIT_WIDTH = STUMPS_WIDTH / 2 + RADIUS

BOUNCE_E = {"hard": 0.62, "normal": 0.55, "soft": 0.45}

SAMPLE_EVERY_S = 0.005
MAX_TIME_S = 5.0
MAX_BOUNCES = 3

# What the model leaves out (PLAN.md section 4). The explainer must name at
# least one of these in its "could be wrong" line.
LEFT_OUT = [
    "swing in the air",
    "drift and dip from spin in the air",
    "seam movement off the pitch",
    "uneven bounce",
    "wind and humidity",
    "ball wear",
    "the bails",
    "the batter",
]


@dataclass(frozen=True)
class Constants:
    cd: float = 0.45
    e: float = 0.55
    kh: float = 0.85
    ks: float = 0.20


@dataclass
class State:
    t: float
    x: float
    y: float
    z: float
    vx: float
    vy: float
    vz: float

    def speed(self) -> float:
        return math.sqrt(self.vx**2 + self.vy**2 + self.vz**2)

    def energy(self) -> float:
        """Kinetic plus potential energy per unit mass (J/kg)."""
        return 0.5 * self.speed() ** 2 + G * self.z


@dataclass
class Flight:
    states: list[State]
    bounces: list[State]  # state just after each bounce, at the contact point
    reached_stumps: bool


def constants_for(pitch_type: str) -> Constants:
    return Constants(e=BOUNCE_E[pitch_type])


def launch_state(speed_kmh: float, release_angle_deg: float, line_deg: float) -> State:
    v = speed_kmh / 3.6
    a = math.radians(release_angle_deg)
    b = math.radians(line_deg)
    return State(
        t=0.0,
        x=RELEASE_X,
        y=0.0,
        z=RELEASE_Z,
        vx=v * math.cos(a) * math.cos(b),
        vy=v * math.cos(a) * math.sin(b),
        vz=v * math.sin(a),
    )


def integrate(
    start: State,
    spin_rpm: float,
    c: Constants,
    dt: float = 0.001,
    drag: bool = True,
    bounce: bool = True,
    stop_at_stumps: bool = True,
) -> Flight:
    """Step the ball forward with RK4 until it reaches the stumps or stops."""
    k = 0.5 * RHO * c.cd * math.pi * RADIUS**2 / MASS if drag else 0.0
    omega = spin_rpm * 2 * math.pi / 60

    def deriv(s: tuple[float, ...]) -> tuple[float, ...]:
        _, _, _, ux, uy, uz = s
        sp = math.sqrt(ux * ux + uy * uy + uz * uz)
        return (ux, uy, uz, -k * sp * ux, -k * sp * uy, -G - k * sp * uz)

    cur = replace(start)
    states = [replace(cur)]
    bounces: list[State] = []
    reached = False

    while cur.t < MAX_TIME_S:
        if stop_at_stumps and cur.x >= PITCH_LENGTH:
            reached = True
            break
        s = (cur.x, cur.y, cur.z, cur.vx, cur.vy, cur.vz)
        k1 = deriv(s)
        k2 = deriv(tuple(s[i] + 0.5 * dt * k1[i] for i in range(6)))
        k3 = deriv(tuple(s[i] + 0.5 * dt * k2[i] for i in range(6)))
        k4 = deriv(tuple(s[i] + dt * k3[i] for i in range(6)))
        n = tuple(s[i] + dt / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]) for i in range(6))

        if bounce and n[2] < RADIUS and n[5] < 0:
            fr = (cur.z - RADIUS) / (cur.z - n[2]) if cur.z != n[2] else 0.0
            if stop_at_stumps and cur.x + fr * (n[0] - cur.x) >= PITCH_LENGTH:
                pass  # reaches the stumps before touching the ground; handled below
            else:
                bx = cur.x + fr * (n[0] - cur.x)
                by = cur.y + fr * (n[1] - cur.y)
                cur = State(
                    t=cur.t + fr * dt,
                    x=bx,
                    y=by,
                    z=RADIUS,
                    vx=n[3] * c.kh,
                    vy=n[4] * c.kh + c.ks * omega * RADIUS,
                    vz=-c.e * n[5],
                )
                bounces.append(replace(cur))
                states.append(replace(cur))
                if len(bounces) > MAX_BOUNCES:
                    break
                continue

        if stop_at_stumps and n[0] >= PITCH_LENGTH:
            fr = (PITCH_LENGTH - cur.x) / (n[0] - cur.x)
            cur = State(
                t=cur.t + fr * dt,
                x=PITCH_LENGTH,
                y=cur.y + fr * (n[1] - cur.y),
                z=cur.z + fr * (n[2] - cur.z),
                vx=n[3],
                vy=n[4],
                vz=n[5],
            )
            states.append(replace(cur))
            reached = True
            break

        cur = State(cur.t + dt, *n)
        states.append(replace(cur))

    return Flight(states=states, bounces=bounces, reached_stumps=reached)


def _sample(flight: Flight) -> list[list[float]]:
    """Rows of [t, x, y, z] every 5 ms, always including bounces and the end."""
    bounce_times = {b.t for b in flight.bounces}
    rows: list[list[float]] = []
    next_t = 0.0
    last = len(flight.states) - 1
    for i, s in enumerate(flight.states):
        due = s.t + 1e-9 >= next_t
        if due or i == last or s.t in bounce_times:
            rows.append([round(s.t, 4), round(s.x, 4), round(s.y, 4), round(s.z, 4)])
        if due:
            next_t = (math.floor(s.t / SAMPLE_EVERY_S + 1e-6) + 1) * SAMPLE_EVERY_S
    return rows


def predict(
    speed_kmh: float,
    release_angle_deg: float,
    line_deg: float,
    spin_rpm: float,
    pitch_type: str = "normal",
    dt: float = 0.001,
    constants: Constants | None = None,
) -> dict:
    """Run the world model and return the prediction object (PLAN.md section 6)."""
    c = constants or constants_for(pitch_type)
    flight = integrate(launch_state(speed_kmh, release_angle_deg, line_deg), spin_rpm, c, dt=dt)
    end = flight.states[-1]

    first_bounce = None
    if flight.bounces:
        b = flight.bounces[0]
        first_bounce = {
            "t": round(b.t, 3),
            "x": round(b.x, 3),
            "y": round(b.y, 3),
            "from_stumps_m": round(PITCH_LENGTH - b.x, 2),
        }

    if flight.reached_stumps:
        height_margin = STUMPS_HEIGHT - (end.z - RADIUS)
        width_margin = HALF_HIT_WIDTH - abs(end.y)
        if height_margin >= 0 and width_margin >= 0:
            outcome, reason = "hit", None
        elif width_margin < 0 and (height_margin >= 0 or -width_margin >= -height_margin):
            outcome, reason = "miss", "wide"
        else:
            outcome, reason = "miss", "over"
        at_stumps = {
            "t": round(end.t, 3),
            "y": round(end.y, 3),
            "z": round(end.z, 3),
            "speed_kmh": round(end.speed() * 3.6, 1),
        }
        margin = {"height": round(height_margin, 3), "width": round(width_margin, 3)}
    else:
        outcome, reason = "miss", "short"
        at_stumps = None
        margin = None

    return {
        "inputs": {
            "speed_kmh": speed_kmh,
            "release_angle_deg": release_angle_deg,
            "line_deg": line_deg,
            "spin_rpm": spin_rpm,
            "pitch_type": pitch_type,
        },
        "constants": asdict(c),
        "trajectory": _sample(flight),
        "bounce": first_bounce,
        "bounces": len(flight.bounces),
        "at_stumps": at_stumps,
        "end": {"t": round(end.t, 3), "x": round(end.x, 3), "y": round(end.y, 3), "z": round(end.z, 3)},
        "outcome": outcome,
        "miss_reason": reason,
        "margin_m": margin,
    }


if __name__ == "__main__":
    import sys

    args = [float(a) for a in sys.argv[1:5]] or [140, -6, 0, 0]
    pitch = sys.argv[5] if len(sys.argv) > 5 else "normal"
    p = predict(*args, pitch_type=pitch)
    verdict = p["outcome"].upper() + (f" ({p['miss_reason']})" if p["miss_reason"] else "")
    print(verdict, "at_stumps:", p["at_stumps"], "bounce:", p["bounce"])
