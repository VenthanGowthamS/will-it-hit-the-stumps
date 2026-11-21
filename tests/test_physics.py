"""Physics suite (PLAN.md sections 4 and 7). Runs in seconds, no LLM."""

import math

import pytest

from app import physics
from app.physics import Constants, State, integrate, launch_state, predict

CM = 0.01


# 1. Closed-form check: drag off, no bounce.
def test_closed_form_full_toss():
    c = Constants(cd=0.0)
    flight = integrate(launch_state(140, -1, 0), 0, c, drag=False, bounce=False)
    end = flight.states[-1]
    v = 140 / 3.6
    a = math.radians(-1)
    t = (physics.PITCH_LENGTH - physics.RELEASE_X) / (v * math.cos(a))
    z = physics.RELEASE_Z + v * math.sin(a) * t - 0.5 * physics.G * t * t
    assert end.t == pytest.approx(t, abs=1e-3)
    assert end.z == pytest.approx(z, abs=1e-3)
    assert round(end.t, 3) == 0.486 and round(end.z, 3) == 0.611


# 2. Time-step check: halving dt moves the height at the stumps by < 5 mm.
@pytest.mark.parametrize("case", [(140, -6, 0, 0), (85, 2, 0, 2000), (140, -3.4, 0, 0)])
def test_time_step_convergence(case):
    a = predict(*case, dt=0.001)["at_stumps"]
    b = predict(*case, dt=0.0005)["at_stumps"]
    assert abs(a["z"] - b["z"]) <= 0.005
    assert abs(a["y"] - b["y"]) <= 0.005


# 3. Drop test: dropped from 1 m, no drag, rebound height is e^2 metres.
@pytest.mark.parametrize("pitch", ["soft", "normal", "hard"])
def test_drop_rebound_height(pitch):
    c = physics.constants_for(pitch)
    start = State(t=0, x=5.0, y=0, z=1.0 + physics.RADIUS, vx=0, vy=0, vz=0)
    flight = integrate(start, 0, c, dt=0.0002, drag=False, stop_at_stumps=False)
    first = flight.bounces[0].t
    second = flight.bounces[1].t
    peak = max(s.z for s in flight.states if first <= s.t <= second) - physics.RADIUS
    assert peak == pytest.approx(c.e**2, abs=2e-3)


# 4. Symmetry.
def test_spin_symmetry():
    left = predict(85, 2, 0, 2000)["at_stumps"]["y"]
    right = predict(85, 2, 0, -2000)["at_stumps"]["y"]
    assert left == pytest.approx(-right, abs=1e-9)
    assert left == pytest.approx(0.188, abs=CM)


def test_zero_spin_zero_line_is_exactly_straight():
    p = predict(140, -6, 0, 0)
    assert all(row[2] == 0 for row in p["trajectory"])
    assert p["at_stumps"]["y"] == 0


def test_line_symmetry():
    assert predict(140, -6, 1.5, 0)["at_stumps"]["y"] == pytest.approx(
        -predict(140, -6, -1.5, 0)["at_stumps"]["y"], abs=1e-9
    )


# 5. Direction of change.
def test_steeper_angle_pitches_shorter():
    lengths = [predict(140, a, 0, 0)["bounce"]["from_stumps_m"] for a in (-4, -6, -8, -10)]
    assert lengths == sorted(lengths)


def test_harder_pitch_bounces_higher():
    heights = [predict(140, -6, 0, 0, pitch)["at_stumps"]["z"] for pitch in ("soft", "normal", "hard")]
    assert heights == sorted(heights) and len(set(heights)) == 3


# 6. Energy never increases between steps.
@pytest.mark.parametrize(
    "case",
    [(140, -6, 0, 0), (155, 8, 3, 2500), (60, -12, -3, -2500), (85, 2, 0, 2000), (60, -12, 0, 0)],
)
def test_energy_never_increases(case):
    speed, angle, line, spin = case
    flight = integrate(launch_state(speed, angle, line), spin, Constants())
    energies = [s.energy() for s in flight.states]
    assert all(b <= a + 1e-6 for a, b in zip(energies, energies[1:]))


# Regression: the seven sample deliveries from PLAN.md section 4 (1 cm tolerance).
SAMPLES = [
    # name, inputs, bounce m short of stumps, height, sideways, outcome, reason
    ("good length", (140, -6, 0, 0), 5.36, 0.58, 0.0, "hit", None),
    ("yorker", (140, -3.4, 0, 0), 1.71, 0.23, 0.0, "hit", None),
    ("short ball", (140, -9, 0, 0), 8.33, 0.91, 0.0, "miss", "over"),
    ("full toss", (140, -1, 0, 0), None, 0.50, 0.0, "hit", None),
    ("wide line", (140, -6, 1.5, 0), 5.36, 0.58, 0.50, "miss", "wide"),
    ("slow ball", (85, 2, 0, 0), 2.23, 0.39, 0.0, "hit", None),
    ("off-break", (85, 2, 0, 2000), 2.23, 0.39, 0.19, "miss", "wide"),
]


@pytest.mark.parametrize("name,inputs,bounce,height,side,outcome,reason", SAMPLES, ids=[s[0] for s in SAMPLES])
def test_sample_deliveries(name, inputs, bounce, height, side, outcome, reason):
    p = predict(*inputs)
    if bounce is None:
        assert p["bounce"] is None
    else:
        assert p["bounce"]["from_stumps_m"] == pytest.approx(bounce, abs=CM)
    assert p["at_stumps"]["z"] == pytest.approx(height, abs=CM)
    assert p["at_stumps"]["y"] == pytest.approx(side, abs=CM)
    assert p["outcome"] == outcome
    assert p["miss_reason"] == reason


def test_good_length_arrival_speed_and_margins():
    p = predict(140, -6, 0, 0)
    assert p["at_stumps"]["t"] == pytest.approx(0.55, abs=1e-3)
    assert p["at_stumps"]["speed_kmh"] == pytest.approx(104.0, abs=0.5)
    assert p["margin_m"] == {"height": pytest.approx(0.168, abs=1e-3), "width": pytest.approx(0.150, abs=1e-3)}


# Edge cases.
def test_slowest_steepest_on_soft_pitch_stops_short():
    p = predict(60, -12, 0, 0, "soft")
    assert p["outcome"] == "miss" and p["miss_reason"] == "short"
    assert p["at_stumps"] is None and p["margin_m"] is None


def test_slowest_steepest_bounces_twice_on_normal_pitch():
    p = predict(60, -12, 0, 0, "normal")
    assert p["bounces"] == 2


@pytest.mark.parametrize("speed", [60, 155])
@pytest.mark.parametrize("angle", [-12, 8])
@pytest.mark.parametrize("line", [-3, 3])
@pytest.mark.parametrize("spin", [-2500, 2500])
@pytest.mark.parametrize("pitch", ["hard", "soft"])
def test_slider_extremes_are_well_formed(speed, angle, line, spin, pitch):
    p = predict(speed, angle, line, spin, pitch)
    assert p["outcome"] in {"hit", "miss"}
    assert (p["outcome"] == "hit") == (p["miss_reason"] is None)
    ts = [row[0] for row in p["trajectory"]]
    assert ts == sorted(ts) and ts[0] == 0
    assert all(row[3] >= physics.RADIUS - 1e-6 for row in p["trajectory"])


def test_trajectory_sampled_every_5ms():
    rows = predict(140, -6, 0, 0)["trajectory"]
    gaps = [b[0] - a[0] for a, b in zip(rows, rows[1:])]
    assert max(gaps) <= 0.005 + 1e-6
