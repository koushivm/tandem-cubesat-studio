"""Optional independent inertial two-body comparison. Requires NumPy and SciPy."""
from datetime import datetime, timezone
from pathlib import Path
import sys

import numpy as np
from scipy.integrate import solve_ivp
from scipy.optimize import brentq
from scipy.spatial.transform import Rotation

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from tandem import Tandem

MU = 398600.4418  # km³/s²


def initial_state(elements):
    """Derive inertial starting vectors from the input, independent of Tandem's samples."""
    rp = 6378.137 + elements["perigee_km"]
    ra = 6378.137 + elements["apogee_km"]
    a = (rp + ra) / 2
    e = (ra - rp) / (ra + rp)
    mean = np.deg2rad(elements["mean_deg"])
    angle = brentq(lambda u: u - e * np.sin(u) - mean, 0, 2 * np.pi, xtol=1e-15)
    axes = Rotation.from_euler("ZXZ", [elements["raan_deg"], elements["inclination_deg"],
                                       elements["argument_deg"]], degrees=True)
    b = np.sqrt(1 - e * e)
    x = axes.apply(a * np.array([np.cos(angle) - e, b * np.sin(angle), 0]))
    v = axes.apply(np.sqrt(MU / a) / (1 - e * np.cos(angle)) *
                   np.array([-np.sin(angle), b * np.cos(angle), 0]))
    return np.r_[x, v]


def derivative(_, y):
    return np.r_[y[3:], -MU * y[:3] / np.linalg.norm(y[:3]) ** 3]


def check_orbits():
    client = Tandem()
    s = client.scenario
    epoch = datetime.fromisoformat(s["epoch"].replace("Z", "+00:00"))
    days = (epoch - datetime(2000, 1, 1, 12, tzinfo=timezone.utc)).total_seconds() / 86400
    g0 = (280.46061837 + 360.98564736629 * days) % 360
    for i, el in enumerate(s["satellites"]):
        el["model"] = "Kepler"
        el["argument_deg"] = 41 + 17 * i
        if i == 2:
            el["apogee_km"] = 33900
        client.select(el["name"], "Chennai")
        rows = client.analyze()["samples"]
        t = np.array([p["time_s"] for p in rows])
        ref = solve_ivp(derivative, (0, t[-1]), initial_state(el), t_eval=t,
                        rtol=1e-13, atol=1e-14, method="DOP853")
        assert ref.success and len(ref.t) == len(t)
        rotation = Rotation.from_euler("z", -g0 - 360.98564736629 * t[:, None] / 86400, degrees=True)
        expected = rotation.apply(ref.y[:3].T)
        actual = np.array([[p["x_km"], p["y_km"], p["z_km"]] for p in rows])
        peak_mm = np.linalg.norm(actual - expected, axis=1).max() * 1e6
        print(f'{el["name"]}: {len(t)} positions, peak difference {peak_mm:.5f} mm')
        assert peak_mm < 1.0


if __name__ == "__main__":
    check_orbits()
