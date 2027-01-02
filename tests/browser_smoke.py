"""Optional integration test. Run after node build.js with Playwright installed."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def smoke(page, html):
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(html.as_uri() + "#deck")
    page.set_default_timeout(7000)
    find = page.locator
    click = page.click
    select = page.select_option

    assert find("#time").inner_text() == "T+03:50"
    click("#help")
    assert find("#guide").is_visible()
    page.keyboard.press("Escape")
    click("[data-jump=start]")
    assert find("#time").inner_text() == "T+00:00"
    click("[data-jump=next]")
    assert find("#time").inner_text() == "T+03:30"
    click("#play")
    page.wait_for_function("document.getElementById('seek').value > 211")
    click("#play")
    for cam in ("top", "aster", "nova", "home"):
        select("#camera", cam)
    for tool in ("plus", "minus", "paths", "paths", "home"):
        click("[data-view=" + tool + "]")
    # Count actual rendered body faces and green jaw strokes, independent of HUD text.
    page.evaluate("""() => {
        const c=document.querySelector('#view').getContext('2d');
        const replace=(key,fn)=>{
            const original=c[key].bind(c);
            c[key]=(...args)=>{fn(...args);return original(...args)};
        };
        replace("drawImage",()=>{window.rendered={labels:[],locks:0,meshes:0}});
        replace("fillText",text=>window.rendered.labels.push(text));
        replace("stroke",()=>{if(c.strokeStyle==="#67efb9")window.rendered.locks++});
        replace("translate",()=>window.rendered.meshes++);
    }""")
    def view_at(t):
        return page.evaluate("""t=>{
            const slider=document.getElementById('seek');
            slider.value=t;
            slider.dispatchEvent(new Event('input'));
            return window.rendered;
        }""", t)
    click("#dockReplay")
    assert find("#rate").input_value() == "5"
    assert int(find("#seek").input_value()) >= 589
    click("#play")
    for width in (390, 1440):
        page.set_viewport_size({"width": width, "height": 906})
        for cam in ("top", "aster", "nova", "home"):
            select("#camera", cam)
            for t, count in ((649, 0), (650, 1), (704, 1), (705, 2), (649, 0)):
                out = view_at(t)
                assert out["meshes"] >= 3, out
                assert sum("LOCKED" in label for label in out["labels"]) == count, out
                assert (out["locks"] > 0) == (count > 0), out
                for name in ("ASTER", "NOVA", "KESTREL"):
                    assert any(name in label for label in out["labels"]), out
    assert "Both ports locked" not in find("#collection").inner_text()
    view_at(705)
    assert "2/2" in find("#collection").inner_text()
    select("#presets", "Biased camera")
    missed = view_at(705)
    assert "NO LATCH" in missed["labels"]
    assert "LOCKED  B" not in missed["labels"]
    click("[data-tab=review]")
    assert "120.6 mm" in find("#reports").inner_text()
    select("#variable", "error")
    click("#plot svg")
    assert find("#deck").is_visible()
    click("[data-tab=review]")
    with page.expect_download() as event:
        click("#telemetryCSV")
    assert len(event.value.path().read_text().splitlines()) == 1703
    click("[data-tab=plan]")
    page.fill("#p-span", "64")
    select("#fault", "none")
    click("#editor button[type=submit]")
    assert "64 m span" in find("#orbit").inner_text()
    with page.expect_download() as event:
        click("#export")
    data = event.value.path().read_bytes()
    assert json.loads(data)["plan"]["span"] == 64
    for content in [b"{}", data]:
        page.set_input_files("#file", {"name": "plan.json", "mimeType": "application/json", "buffer": content})
        if content == b"{}":
            find("#error").wait_for(state="visible")
        else:
            find("#error").wait_for(state="hidden")
    assert find("#presets option:checked").inner_text() == "Imported plan"
    select("#presets", "Wide formation")
    click("[data-tab=batch]")
    select("#count", "25")
    click("#startBatch")
    find("#results").wait_for(state="visible")
    assert find("#trials tr").count() == 25
    click("#failed")
    click("#trials button >> nth=0")
    assert find("#deck").is_visible()
    assert "Trial" in find("#presets option:checked").inner_text()
    click("[data-tab=batch]")
    assert find("#results").is_visible()
    select("#presets", "Stereo survey")
    click("[data-tab=batch]")
    select("#experiment", "sweep")
    click("#startBatch")
    find("#results").wait_for(state="visible", timeout=60000)
    assert find("#bands button").count() == 10
    click("[data-band='9']")
    assert "60 mm" in find("#bands [aria-pressed=true]").inner_text()
    with page.expect_download() as event:
        click("#trialsCSV")
    assert len(event.value.path().read_text().splitlines()) == 251
    select("#count", "500")
    click("#startBatch")
    click("#startBatch")
    assert "stopped early" in find("#progress").inner_text()
    for width in (320, 375, 390, 540, 740, 895, 1024, 1440):
        page.set_viewport_size({"width": width, "height": 860})
        for tab in ("deck", "plan", "batch", "review"):
            if page.locator("#toolNav").is_hidden():
                click("#openRail")
            click("[data-tab=" + tab + "]")
            overflow = page.evaluate("document.documentElement.scrollWidth - innerWidth")
            assert overflow <= 1, (width, tab, overflow)
    assert not errors, errors
    print(f"Browser checks passed for {html.name}")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        for html in (ROOT / "index.html", ROOT / "dist/Tandem.html"):
            page = browser.new_page(offline=True, viewport={"width": 1440, "height": 960})
            smoke(page, html)
            page.close()
        browser.close()
