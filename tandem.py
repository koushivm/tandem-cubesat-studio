"""Tandem client for local analysis and live browser sessions. Standard library only."""
import copy
import json
import os
from pathlib import Path
import re
import subprocess
import urllib.error
import urllib.request


class Tandem:
    """Use Tandem() for a local Node process, or Tandem(url) to join a session."""

    def __init__(self, url=None):
        self._base = None
        self.revision = None
        if url:
            match = re.fullmatch(r"(http://127\.0\.0\.1:[0-9]{1,5})/#tandem=([0-9a-f]{48})", url.strip())
            if not match:
                raise ValueError("Use the private URL printed by node connect.js")
            self._base, self._key = match.groups()
            self.pull()
        else:
            self.document = self._node("--example")

    @property
    def scenario(self):
        return self.document["scenario"]

    def _node(self, action, data=None):
        engine = Path(__file__).resolve().with_name("connect.js")
        result = subprocess.run(["node", os.fspath(engine), action], capture_output=True,
                                input=data, encoding="utf-8", timeout=90)
        if result.returncode:
            raise ValueError(result.stderr.strip())
        return json.loads(result.stdout)

    def _api(self, path, body=None):
        if self._base is None:
            raise RuntimeError("Connect to a live Tandem session first.")
        request = urllib.request.Request(
            self._base + path, data=body,
            headers={"X-Tandem": self._key, "Content-Type": "application/json"})
        try:
            # Never send the local token through a configured HTTP proxy.
            with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(
                    request, timeout=90) as res:
                return json.load(res)
        except urllib.error.HTTPError as error:
            raise ValueError(json.load(error)["error"]) from error

    def _encode(self, include_channel=True):
        data = self.document if include_channel else dict(self.document, channel=None)
        return json.dumps(data, ensure_ascii=False, allow_nan=False)

    def pull(self):
        state = self._api("/state")
        self.document, self.revision = state["document"], state["revision"]
        return self

    def publish(self):
        body = json.dumps({"revision": self.revision, "document": self.document}, allow_nan=False)
        self.revision = self._api("/publish", body.encode())["revision"]
        return self.revision

    def select(self, satellite, site):
        """Select both objects by name. Existing series belong to the old path."""
        def index(group, name):
            for i, obj in enumerate(self.scenario[group]):
                if obj["name"] == name:
                    return i
            raise ValueError(f"Unknown object {name!r}")
        i, j = index("satellites", satellite), index("sites", site)
        self.document.update(satellite=i, site=j, channel=None)
        return self

    def add_satellite(self, name, **elements):
        spacecraft = dict(self.scenario["satellites"][0], name=name, **elements)
        self.scenario["satellites"].append(spacecraft)
        self.document["channel"] = None
        return spacecraft

    def add_site(self, name, lat_deg, lon_deg, kind="Facility", mask_deg=10):
        site = dict(name=name, lat_deg=lat_deg, lon_deg=lon_deg, kind=kind, mask_deg=mask_deg)
        self.scenario["sites"].append(site)
        self.document["channel"] = None
        return site

    def analyze(self):
        """Evaluate current inputs without replacing the shared scenario."""
        raw = self._encode(False)
        if self._base is None:
            return self._node("--run", raw)
        return self._api("/analyze", raw.encode())

    def mission(self, preset="Stereo survey", parameters=None, commands=None, fleet=None):
        """Fly a docking preset and optionally schedule a follow-on fleet."""
        body = {"preset": preset, "parameters": {} if parameters is None else parameters,
                "commands": [] if commands is None else commands}
        if fleet is not None:
            body["fleet"] = fleet
        raw = json.dumps(body, allow_nan=False)
        if self._base is None:
            return self._node("--mission", raw)
        return self._api("/mission", raw.encode())

    def channel(self, name, unit, values):
        self.document["channel"] = dict(name=name, unit=unit, values=[float(v) for v in values])
        return self

    def save(self, filename):
        raw = self._encode()
        self._node("--run", raw)
        with open(filename, "x", encoding="utf-8") as out:
            out.write(raw + "\n")

    def load(self, filename):
        raw = Path(filename).read_text(encoding="utf-8")
        self._node("--run", raw)
        self.document = json.loads(raw)
        return self

    def sweep(self, field, values):
        """Study one selected satellite property. Restore the input even on failure."""
        selected = self.scenario["satellites"][self.document["satellite"]]
        if field not in selected:
            raise ValueError("Unknown satellite parameter")
        saved = copy.deepcopy(selected[field])
        results = []
        try:
            for value in values:
                selected[field] = value
                pair = self.analyze()["pair"]
                results.append((value, pair["covered_s"], pair["longest_gap_s"]))
        finally:
            selected[field] = saved
        return results
