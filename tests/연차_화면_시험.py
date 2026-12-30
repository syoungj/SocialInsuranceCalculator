"""연차 결과 카드의 막대·글자 배치를 폭 360/390/1160에서 확인합니다. (실행: python tests/연차_화면_시험.py)"""
from _common import server, browser, setd, ok, report

CASES = ['2026-12-24', '2026-11-05', '2027-11-04', '2024-05-01']   # 입사 2023-11-05 기준
CHECK = """const tr=document.querySelector('.lv2-track'); if(!tr) return null;
const r=x=>x?x.getBoundingClientRect():null; const dot=r(document.querySelector('.lv2-dot')), t=r(tr);
const at=r(document.querySelector('.lv2-at')), rm=r(document.querySelector('.lv2-remain'));
return {dotIn: !dot || (dot.left>=t.left-0.5 && dot.right<=t.right+0.5),
        overlap: !!(at&&rm) && !(at.right<=rm.left || rm.right<=at.left),
        wide: document.documentElement.scrollWidth > document.documentElement.clientWidth}"""
SWITCH = """const b=[...document.querySelectorAll('#xpSwitch button')];
return {cut: b.some(x=>x.scrollWidth>x.clientWidth+1), wide: document.documentElement.scrollWidth > innerWidth}"""

with server():
    for w in (360, 390, 1160):
        with browser(w, mobile=w < 500) as d:
            d.execute_script("goToLabor()")
            setd(d, 'lvHire', '2023-11-05')
            for at in CASES:
                setd(d, 'lvAt', at)
                i = d.execute_script(CHECK)
                ok(f'{w} {at} 막대 배치', i and i['dotIn'] and not i['overlap'] and not i['wide'], i)
            # 회계연도 두 묶음
            d.find_element('id', 'lvFiscal').click()
            setd(d, 'lvHire', '2026-03-11'); setd(d, 'lvAt', '2027-01-24')
            i = d.execute_script(CHECK)
            ok(f'{w} 회계연도 두 묶음 배치', i and not i['wide'], i)
            d.execute_script("showStep('stepExpert'); openExpertItem('totalBill')")
            i = d.execute_script(SWITCH)
            ok(f'{w} 전환 단추 글자 안 잘림', not i['cut'] and not i['wide'], i)
report()
