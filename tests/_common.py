"""시험용 공통 도구: 계산기 폴더를 내 PC 안에서만 띄우고(127.0.0.1) 엣지 시험 브라우저를 엽니다."""
import pathlib, subprocess, sys, time, contextlib
from selenium import webdriver
from selenium.webdriver.edge.options import Options

ROOT = pathlib.Path(__file__).resolve().parent.parent   # 계산기 폴더
PORT = 8767
URL = f'http://127.0.0.1:{PORT}/index.html'

results = []

def ok(name, cond, detail=''):
    results.append((bool(cond), name, '' if cond else str(detail)[:300]))

def report():
    bad = [r for r in results if not r[0]]
    for good, name, detail in results:
        print(('OK ' if good else 'NG ') + name + ('' if good else ' :: ' + detail))
    print(f'\n통과 {len(results) - len(bad)} / {len(results)}')
    sys.exit(1 if bad else 0)

@contextlib.contextmanager
def server():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1', '--directory', str(ROOT)],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(0.8)
    try:
        yield
    finally:
        srv.terminate()

@contextlib.contextmanager
def browser(width, mobile=False):
    """시험 브라우저는 한 번에 하나만 열고, 끝나면 반드시 닫습니다."""
    o = Options()
    o.add_argument('--headless=new')
    o.set_capability('ms:loggingPrefs', {'browser': 'ALL'})
    if mobile:
        o.add_experimental_option('mobileEmulation', {'deviceMetrics': {'width': width, 'height': 1600, 'pixelRatio': 1, 'touch': True},
                                                      'userAgent': 'Mozilla/5.0 (Linux; Android 14) Mobile'})
    else:
        o.add_argument(f'--window-size={width},1800')
    d = webdriver.Edge(options=o)
    try:
        d.get(URL)
        time.sleep(1.2)
        yield d
    finally:
        d.quit()

def setd(d, el_id, value):
    d.execute_script("const e=document.getElementById(arguments[0]); e.value=arguments[1];"
                     "e.dispatchEvent(new Event('change',{bubbles:true}));", el_id, value)
    time.sleep(0.25)

def text(d, el_id='lvResult'):
    t = d.find_element('id', el_id).text
    return t, t.replace('\n', '')

def open_all(d):
    d.execute_script("document.querySelectorAll('#lvResult details').forEach(x=>x.open=true)")

def js_errors(d):
    return [l['message'][:200] for l in d.get_log('browser')
            if l['level'] == 'SEVERE' and 'manifest' not in l['message'] and 'favicon' not in l['message']]
