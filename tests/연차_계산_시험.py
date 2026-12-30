"""연차 계산 결과가 맞는지 확인합니다. (실행: python tests/연차_계산_시험.py)"""
from _common import server, browser, setd, text, open_all, js_errors, ok, report

def leave(d, w):
    d.execute_script("goToLabor()")
    ok(f'{w} 기준 날짜는 처음에 오늘', d.find_element('id', 'lvAt').get_attribute('value') != '')

    # 입사일 기준 기본
    setd(d, 'lvHire', '2023-11-05'); setd(d, 'lvAt', '2026-12-22')
    t, tn = text(d)
    ok(f'{w} 지금 16일', '16일' in tn and '2027년 11월 4일까지 쓰면' in t, t[:300])
    ok(f'{w} 다음 연차 16일', '2027년 11월 5일에 16일 생겨요' in t)
    ok(f'{w} 수당 기간', '2027년 11월 5일에서 2030년 11월 4일 사이에 연차 수당을 줘야 해요' in tn)

    # 입사 첫해
    setd(d, 'lvAt', '2024-03-01')
    t, tn = text(d)
    ok(f'{w} 첫해 3일', '\n3일' in t and '매달 5일에 1일씩' in t and '2024년 11월 4일까지' in t and '2024년 3월 5일에 1일 생겨요' in t, t[:300])
    open_all(d); t, tn = text(d)
    ok(f'{w} 사용촉진 날짜', '2024년 8월 5일 ~ 8월 14일' in t and '2024년 10월 4일까지' in t
       and '2024년 10월 5일 ~ 10월 9일' in t and '2024년 10월 25일까지' in t, t[:300])

    # 회계연도 기준: 두 묶음
    d.find_element('id', 'lvFiscal').click()
    setd(d, 'lvHire', '2026-03-15'); setd(d, 'lvAt', '2027-01-15')
    t, tn = text(d)
    ok(f'{w} 회계연도 22일', '22일' in t and '10일은 2027년 3월 14일까지' in t and '12일은 2027년 12월 31일까지' in t, t[:300])
    ok(f'{w} 회계연도 수당 두 기간', '10일은 2027년 3월 15일에서 2030년 3월 14일 사이에, 12일은 2028년 1월 1일에서 2030년 12월 31일 사이에 연차 수당' in tn, t[:300])
    setd(d, 'lvAt', '2026-12-20')
    t, tn = text(d)
    ok(f'{w} 회계연도 비례분', '2027년 1월 1일에 12.0일 생겨요' in t and '15 × 292 ÷ 365' in t, t[:300])

    # 연도별 표 합계 (2026-12-29 확정 값)
    setd(d, 'lvHire', '2008-09-16'); setd(d, 'lvAt', '2026-12-29'); open_all(d)
    tot = d.find_element('class name', 'lv2-totals').text
    ok(f'{w} 2008 회계연도 총 331.4일', '총 331.4일' in tot and '90일' in tot and '입사일 기준으로 세면 342일' in tot and '2011년 7월 전에는' in tot, tot)
    d.find_element('id', 'lvFiscal').click(); setd(d, 'lvAt', '2026-12-29'); open_all(d)
    tot = d.find_element('class name', 'lv2-totals').text
    ok(f'{w} 2008 입사일 기준 총 342일', '총 342일' in tot and '입사일 기준으로 세면' not in tot, tot)
    btn = d.find_elements('class name', 'lv2-more-btn')
    ok(f'{w} 2008 끝난 줄 접힘', btn and '더 보기' in btn[0].text, [b.text for b in btn])
    first = d.execute_script("const r=[...document.querySelectorAll('.lv-list-table tbody tr')].find(r=>!r.classList.contains('lv2-tr-more'));return r?r.innerText:''")
    ok(f'{w} 2017-05-29 전 입사는 첫해 11일 없음', '매달' not in first, first)
    setd(d, 'lvHire', '2017-05-29'); open_all(d)
    tot = d.find_element('class name', 'lv2-totals').text
    ok(f'{w} 2017-05-29 입사 151일, 안내 없음', '총 151일' in tot and '2011년 7월 전에는' not in tot, tot)
    setd(d, 'lvHire', '2017-05-30'); open_all(d)
    tot = d.find_element('class name', 'lv2-totals').text
    ok(f'{w} 2017-05-30 입사 162일 (첫해 11일 포함)', '총 162일' in tot, tot)

    # 퇴사하면?
    setd(d, 'lvHire', '2020-01-01'); setd(d, 'lvAt', '2020-12-01'); setd(d, 'lvEnd', '2020-12-31')
    t, tn = text(d)
    ok(f'{w} 퇴사 하루 차이 경고', '퇴사 때 정산할 연차 11일' in t and '하루 차이로 2021년 1월 1일에 생길 15일' in t, t[:300])
    sw = d.execute_script("return [document.documentElement.scrollWidth, innerWidth]")
    ok(f'{w} 가로 밀림 없음', sw[0] <= sw[1], sw)
    ok(f'{w} 자바스크립트 오류 없음', not js_errors(d), js_errors(d))

def switch(d, w):
    # 상세 계산 위 전환 단추에서 연차 계산으로
    d.execute_script("showStep('stepExpert'); openExpertItem('totalBill')")
    labels = d.execute_script("return [...document.querySelectorAll('#xpSwitch button')].map(b=>b.textContent)")
    ok(f'{w} 전환 단추 5개', labels == ['상세 계산', '외국인', '보험별', '신고 요청', '연차 계산'], labels)
    d.find_element('xpath', "//nav[@id='xpSwitch']/button[5]").click()
    import time; time.sleep(0.5)
    st = d.execute_script("const s=document.getElementById('stepLabor');return [getComputedStyle(s).display, document.getElementById('lvTitle').textContent, document.querySelector('.step.active')?.id]")
    ok(f'{w} 연차 계산으로 이동', st[0] != 'none' and st[1] == '연차 계산', st)

with server():
    for w, mobile in ((390, True), (1280, False)):
        with browser(w, mobile) as d:
            leave(d, w)
        with browser(w, mobile) as d:
            switch(d, w)
report()
