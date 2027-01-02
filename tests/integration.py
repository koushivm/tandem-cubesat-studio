"""Exercise the Python client and both local and shared analysis paths."""
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from tandem import Tandem


def run():
    local = Tandem()
    result = local.analyze()
    assert len(result["samples"]) == 721
    assert abs(result["pair"]["covered_s"] - 450.023) < .001
    original = local.scenario["satellites"][0]["inclination_deg"]
    rows = local.sweep("inclination_deg", [30, 52, 60])
    assert rows[0][1] > rows[2][1]
    assert local.scenario["satellites"][0]["inclination_deg"] == original
    with TemporaryDirectory() as tmp:
        out = Path(tmp) / "scenario.json"
        local.save(out)
        assert local.load(out).analyze() == result
        try:
            local.save(out)
        except FileExistsError:
            pass
        else:
            raise AssertionError("Overwrote an existing file")
    with subprocess.Popen(["node", "connect.js"], cwd=ROOT, stdout=subprocess.PIPE, text=True) as proc:
        try:
            url = proc.stdout.readline().strip()
            writer, reader = Tandem(url), Tandem(url)
            assert writer.analyze() == result
            writer.add_satellite("Sundial", inclination_deg=88)
            writer.add_site("Delta", 10.9, 79.8, kind="Target")
            writer.select("Sundial", "Delta")
            data = writer.analyze()
            assert len(reader.pull().scenario["sites"]) == 4
            writer.channel("Delay", "ms", (r["range_km"] / 299.792458 for r in data["samples"]))
            assert writer.publish() == 1
            try:
                reader.publish()
            except ValueError as exc:
                assert "changed" in str(exc)
            else:
                raise AssertionError("Stale write was accepted")
            assert reader.pull().document == writer.document
            args = dict(preset="Jammed collar", parameters={"seed": 42},
                        commands=[{"at": 710, "action": "restore", "id": 1}], fleet={"hours": 2})
            r = writer.mission(**args)
            assert r == local.mission(**args)
            assert r["verification"]["pass"] and r["flight"]["summary"]["duration"] == 715
            assert len(r["telemetry"]) == 1432
            print("Python local and live clients, custom curves, stale writes and mission verified")
        finally:
            proc.terminate()


if __name__ == "__main__":
    run()
