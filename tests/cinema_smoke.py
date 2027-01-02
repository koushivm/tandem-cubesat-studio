"""Render actual orbital camera pixels and exercise the new controls offline."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def check(page, filename):
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_default_timeout(16000)
    page.goto(filename.as_uri() + "#deck")
    click, find, select = page.click, page.locator, page.select_option
    assert find('#view').get_attribute('data-renderer') in ('WebGL 2', 'Canvas 2D')
    page.evaluate("""()=>{
        window.scrub=t=>{const s=document.querySelector('#seek');s.value=t;s.dispatchEvent(new Event('input'))};
        window.surface=id=>{
            // Earth patch clear of both spacecraft, the inset and the axis key.
            const canvas=document.querySelector(id), c=canvas.getContext('2d');
            const w=canvas.width,h=canvas.height;
            const data=c.getImageData(Math.floor(w*.14),Math.floor(h*.81),Math.floor(w*.18),Math.floor(h*.11)).data;
            let checksum=5381;for(let i=0;i<data.length;i+=4)checksum=(checksum*33+data[i]+3*data[i+1]+5*data[i+2])>>>0;
            return checksum;
        };
    }""")

    def patch(t):
        return page.evaluate("t=>{scrub(t);return surface('#view')}", t)

    def tool(name, bar='filmbar'):
        click('#'+bar+' [data-film='+name+']')

    def settings(key, val):
        tool('earth')
        select('#'+key, val)
        click('#doneFilm')

    tool('clean')
    a, b, c = [patch(t) for t in (645, 650, 705)]
    assert len({a, b, c}) == 3
    assert patch(650) == b
    assert patch(645) == a
    settings('earthMotion', '0')
    assert patch(650) == patch(684) == patch(705)
    settings('earthMotion', '1')
    assert patch(705) == c
    patch(635)  # At the shadow boundary the automatic lighting is in transition.
    modes = set()
    tool('earth')
    for lighting in ('blue', 'night', 'dawn', 'flight'):
        select('#lighting', lighting)
        modes.add(page.evaluate("surface('#view')"))
    assert len(modes) == 4
    for flag in ('showClouds', 'showStars', 'showGrid', 'showLabels', 'showScope'):
        click('#'+flag)
    for frame in ('space', 'low', 'wide', 'orbit'):
        select('#framing', frame)
    select('#detail', 'eco')
    assert find('#view').get_attribute('data-renderer') == 'Canvas 2D'
    click('#resetFilm')
    click('#doneFilm')
    patch(705)
    assert find('#view').get_attribute('aria-label').count('Docked') == 2
    for view in ('sweep', 'profile', 'home'):
        select('#camera', view)
        patch(705)
        assert find('#view').get_attribute('aria-label').count('Docked') == 2
    tool('expand')
    assert page.evaluate("document.body.classList.contains('cinema')")
    page.keyboard.press('Escape')
    assert not page.evaluate("document.body.classList.contains('cinema')")
    with page.expect_download() as save:
        tool('snapshot')
    assert save.value.path().read_bytes()[:8] == bytes.fromhex("89504e470d0a1a0a")
    print(filename.name, 'moving Earth, rewind, motion toggle, light, camera and PNG passed', flush=True)

    # Advance animation timestamps deterministically, independently of machine speed.
    page.evaluate("""()=>{
      const original=window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame=cb=>{
        if(cb.name==='tick'||cb.name==='runFlight'){window.clockStep=cb;return 850000;}
        return original(cb);
      };
      window.startStep=id=>{document.querySelector(id).click();window.at=performance.now()};
      window.advance=ms=>{window.at+=ms;window.clockStep(window.at)};
    }""")
    for i, end in [(0,651),(1,705)]:
        page.evaluate("id=>startStep(id)", '#portClip'+str(i))
        assert find('#rate').input_value() == '1'
        assert int(find('#seek').input_value()) == (638 if i == 0 else 693)
        orig = page.evaluate("surface('#view')")
        page.evaluate("advance(150)")
        assert page.evaluate("surface('#view')") != orig, (i,orig)
        click('#play')
        frozen = page.evaluate("surface('#view')")
        page.evaluate("advance(100)")
        assert page.evaluate("surface('#view')") == frozen
        select('#rate','25')
        page.evaluate("startStep('#play')")
        page.evaluate("()=>{for(let n=0;n<4;n++)advance(250)}")
        assert int(find('#seek').input_value()) == end
        assert find('#play').get_attribute('aria-label') == 'Play'

    select('#presets','Thermal limit')
    assert all(find('#portClip'+str(i)).is_disabled() for i in range(2))
    select('#presets','Stereo survey')
    click('[data-tab=pilot]')
    assert find('#exterior').is_visible() and find('#practicebar').is_visible()
    tool('clean', 'practicebar')
    initial = page.evaluate("surface('#exterior')")
    page.evaluate("startStep('#fly')")
    page.evaluate("advance(250)")
    assert page.evaluate("surface('#exterior')") != initial
    click('#fly')
    select('#trainingView','scope')
    assert not find('#practicebar').is_visible()
    select('#trainingView','sweep')
    assert find('#exterior').is_visible()
    print(filename.name,'port replays, trainer motion and pause passed',flush=True)

    click('[data-tab=deck]')
    if page.evaluate("!!window.MediaRecorder && !!HTMLCanvasElement.prototype.captureStream && ['video/webm;codecs=vp8','video/webm','video/mp4'].some(t=>MediaRecorder.isTypeSupported(t))"):
        tool('record')
        assert find('#filmbar [data-film=record]').get_attribute('aria-pressed') == 'true'
        for t in range(621,681,4):
            patch(t)
        with page.expect_download() as movie:
            tool('record')
        assert movie.value.path().stat().st_size > 1000
        if os.getenv("CHECK_MOVIE"):
            movie.value.save_as(os.environ["CHECK_MOVIE"])
        print(filename.name,'recording downloaded',flush=True)
    for width in (320,375,390,540,740,895,1024,1440):
        page.set_viewport_size({'width':width,'height':840})
        for name in ('deck','pilot'):
            if page.locator("#toolNav").is_hidden():
                click("#openRail")
            click('[data-tab='+name+']')
            out = page.evaluate("""()=>[...document.querySelectorAll('.filmbar,.viewer,.strip,.controls')]
                 .filter(n=>n.offsetWidth&&n.scrollWidth-n.offsetWidth>1).map(n=>[n.className,n.scrollWidth-n.offsetWidth])""")
            assert not out, (name,width,out)
    assert not errors,errors
    print(filename.name,'responsive checks passed',flush=True)


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        for source in (ROOT/'index.html', ROOT/'dist/Tandem.html'):
            pg = browser.new_page(offline=True,viewport={'width':1440,'height':960},reduced_motion="no-preference")
            check(pg,source)
            pg.close()
        browser.close()
