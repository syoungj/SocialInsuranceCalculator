"""연차 서면 파일 받기를 확인합니다: PC는 PDF·워드·한글(.hwp/.hwpx), 폰은 PDF만. (실행: python tests/한글_서면_시험.py)
한글 부품(rhwp)이 커서 처음 만들 때 몇 초 걸립니다. 만든 파일은 저장하지 않고 크기만 봅니다."""
import time
from _common import server, browser, setd, ok, report, js_errors

PREP = ("document.querySelector('#lvResult details').open=true;"
        "const y=lvDocList.find(x=>x.stage===1 && x.key.indexOf('y')>=0)||lvDocList[lvDocList.length-2];"
        "lvDocSet('sel', y.key); lvDocSet('date','2027-05-05')")

with server():
    for mobile in (False, True):
        tag = '폰' if mobile else 'PC'
        with browser(393 if mobile else 1200, mobile) as d:
            d.execute_script("goToLabor()")
            setd(d, 'lvHire', '2023-11-05'); setd(d, 'lvAt', '2027-05-05')
            d.execute_script(PREP)
            btns = [b.text for b in d.find_elements('css selector', '#lvDocBox .lv-doc-btn')]
            if mobile:
                ok(f'{tag} PDF 단추만', btns == ['PDF 받기'], btns)
                continue
            ok(f'{tag} 단추 4개', len(btns) == 4 and any('.hwp)' in b for b in btns) and any('.hwpx' in b for b in btns), btns)
            d.execute_script("window._got=[]; lvDocSave=(f)=>window._got.push([f.name,f.size])")
            for k in ('hwp', 'hwpx'):
                d.execute_script("lvDocHangul(arguments[0], document.querySelector(\"#lvDocBox .lv-doc-btn[onclick*='\"+arguments[0]+\"']\"))", k)
                for _ in range(120):
                    if d.execute_script("return window._got.length") >= (1 if k == 'hwp' else 2): break
                    time.sleep(0.5)
            got = d.execute_script("return window._got")
            ok(f'{tag} 한글 파일 두 개 만들어짐', len(got) == 2 and all(s > 3000 for _, s in got), got)
            ok(f'{tag} 자바스크립트 오류 없음', not js_errors(d), js_errors(d))
report()
