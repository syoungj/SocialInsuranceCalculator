// ========================================
// 노무 계산 > 연차 계산 (2026-12-22)
// 4대보험 계산과 따로 떼기 쉽게 이 파일 하나에 모음 (index.html의 #stepLabor 덩어리와 짝)
//
// 계산 기준 (근로기준법 제60조·제61조, 사용자님과 정한 것)
// - 1년 미만: 1개월 개근마다 1일, 최대 11일. 입사일의 다음 달 같은 날에 생김 (그 날이 없으면 그다음 달 1일)
//   사용 기한은 입사 1년이 되는 날의 전날까지 (회계연도 기준이어도 같음)
// - 입사일 기준: 매 주년에 15일, 3년째부터 2년마다 1일 가산, 최대 25일. 다음 주년 전날까지 사용
// - 회계연도 기준: 입사 후 첫 회계연도 시작일에 비례분 15 × 입사한 회계연도에 근무한 날 ÷ 그 회계연도 날수
//   (소수점 첫째 자리까지만 보여 줌, 어림은 사업장이 정함), 그 뒤 회계연도 시작일마다 15일
//   가산(16일~)은 입사한 회계연도를 근속 연수에 넣지 않고 셈 (2주년째 회계연도부터 1년)
// - 연차는 생기는 날에 재직 중이어야 생김 (마지막 근무일 ≥ 생기는 날)
// - 결근·출근율 80%는 계산하지 않고 안내만 (결근 있는 달 수만큼 빼라고)
// - 남은 연차는 하나도 안 썼다고 보고 계산 / 화면은 질문(지금 몇 개·언제까지·다음·수당)에 문장으로 답하고 나머지는 접어 둠
// ========================================

const LV_DAY = 86400000;
const LV_WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const LV_YEARS_DEFAULT = 6;     // 퇴사일이 없을 때 처음 보여 주는 햇수
let lvBasis = 'hire';           // 결과에서 보는 기준: hire(입사일) / fiscal(회계연도)
let lvYears = LV_YEARS_DEFAULT;

// ---------- 날짜 도우미 (시간대 영향 없게 UTC 숫자로) ----------
function lvParse(s) {
    if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
}
function lvYMD(t) { const d = new Date(t); return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]; }
function lvFmt(t) { const [y, m, d] = lvYMD(t); return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; }
function lvFmtW(t) { return `${lvFmt(t)} (${LV_WEEK[new Date(t).getUTCDay()]})`; }
function lvAddDays(t, n) { return t + n * LV_DAY; }
function lvDiffDays(a, b) { return Math.round((b - a) / LV_DAY); }
function lvLastDay(y, m0) { return new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate(); }

// n달 뒤 같은 날 — 그 날이 없으면 그다음 달 1일 (1/31 + 1달 → 3/1)
function lvAddMonths(t, n) {
    const [y, m, d] = lvYMD(t);
    const base = new Date(Date.UTC(y, m - 1 + n, 1));
    const yy = base.getUTCFullYear(), mm = base.getUTCMonth();
    return d <= lvLastDay(yy, mm) ? Date.UTC(yy, mm, d) : Date.UTC(yy, mm + 1, 1);
}
// n달 앞 같은 날 — 그 날이 없으면 그 달 말일
function lvSubMonths(t, n) {
    const [y, m, d] = lvYMD(t);
    const base = new Date(Date.UTC(y, m - 1 - n, 1));
    const yy = base.getUTCFullYear(), mm = base.getUTCMonth();
    return Date.UTC(yy, mm, Math.min(d, lvLastDay(yy, mm)));
}

// 개수 표시: 정수면 그대로, 소수면 첫째 자리까지
function lvNum(n) {
    const r = Math.round(n * 10) / 10;
    return Number.isInteger(r) ? String(r) : r.toFixed(1);
}
// 근속 n년째 연차 개수 (1·2년 15일, 3·4년 16일 … 최대 25일)
function lvAnnual(years) { return Math.min(25, 15 + Math.floor((years - 1) / 2)); }

// ---------- 연차 묶음 만들기 ----------
// 묶음 = { kind: 'month' | 'year', amt, arise(생기는 날), expire(마지막 사용 가능일), label, formula? }
function lvBuckets(hire, basis, fsMonth, until) {
    const list = [];
    const anniv1 = lvAddMonths(hire, 12);
    for (let n = 1; n <= 11; n++) {
        const a = lvAddMonths(hire, n);
        if (a >= anniv1 || a > until) break;
        list.push({ kind: 'month', n, amt: 1, arise: a, expire: lvAddDays(anniv1, -1), label: '1년 미만분' });
    }
    if (basis === 'hire') {
        for (let n = 1; ; n++) {
            const a = lvAddMonths(hire, 12 * n);
            if (a > until) break;
            const next = lvAddMonths(hire, 12 * (n + 1));
            list.push({ kind: 'year', amt: lvAnnual(n), arise: a, expire: lvAddDays(next, -1), label: `${n}주년분` });
        }
    } else {
        const hy = lvYMD(hire)[0];
        const startIsFs = Date.UTC(hy, fsMonth - 1, 1) === hire;   // 회계연도 첫날 입사
        let y1 = hy;
        if (Date.UTC(y1, fsMonth - 1, 1) <= hire) y1 += 1;           // 입사 뒤 첫 회계연도 시작일의 해
        for (let k = 1; ; k++) {
            const fk = Date.UTC(y1 + k - 1, fsMonth - 1, 1);
            if (fk > until) break;
            const next = Date.UTC(y1 + k, fsMonth - 1, 1);
            const b = { kind: 'year', arise: fk, expire: lvAddDays(next, -1) };
            if (k === 1 && !startIsFs) {
                const prev = Date.UTC(y1 - 1, fsMonth - 1, 1);
                const worked = lvDiffDays(hire, fk);
                const fyDays = lvDiffDays(prev, fk);
                b.amt = 15 * worked / fyDays;
                b.label = '입사한 회계연도 비례분';
                b.formula = `15 × ${worked} ÷ ${fyDays}`;
            } else {
                b.amt = lvAnnual(k);   // 입사한 해도 1년으로 셈 (2026-12-23 사용자 확정: 3월 입사 → 2029.1.1에 16일)
                b.label = fsMonth === 1 ? `${lvYMD(fk)[0]}년분` : `${lvYMD(fk)[0]}년 ${fsMonth}월~ 회계연도분`;
            }
            list.push(b);
        }
    }
    return list.sort((x, y) => x.arise - y.arise);   // 생기는 날 순서 (회계연도는 비례분이 1년 미만분 사이에 끼므로)
}

// t 날짜에 남아 있는 연차 (안 썼다고 보고) — 사용 기한별로 나눔
function lvHeld(list, t) {
    const by = new Map();
    list.forEach(b => {
        if (b.arise <= t && t <= b.expire) by.set(b.expire, (by.get(b.expire) || 0) + b.amt);
    });
    const parts = [...by.entries()].sort((a, b) => a[0] - b[0]).map(([exp, amt]) => ({ exp, amt }));
    return { total: parts.reduce((s, p) => s + p.amt, 0), parts };
}

function lvHeldHtml(h) {
    if (!h.total) return '<b>0일</b>';
    const sub = h.parts.map(p => `<small>${lvNum(p.amt)}일 · ${lvFmt(p.exp)}까지</small>`).join('');
    return `<b>${lvNum(h.total)}일</b>${sub}`;
}

// ---------- 화면 (2026-12-22 다시 만듦: 표 대신 질문에 문장으로 답하고, 자세한 건 접어 둠) ----------
// 초보자가 묻는 것: 지금 몇 개? 언제까지 써야? 다음엔 언제 몇 개? 안 쓰면 수당은 언제?
function lvToday() {
    const n = new Date();
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}
function lvMD(t) { const [, m, d] = lvYMD(t); return `${m}월 ${d}일`; }
function lvDate(t) { const [y, m, d] = lvYMD(t); return `${y}년 ${m}월 ${d}일`; }

// 첫 화면 [연차 계산] → 목록 없이 바로 연차 계산 (2026-12-23 "노무 계산" 묶음 없앰)
function goToLabor() {
    showStep('stepLabor');
    lvOpen('leave');
}

function lvShowList() {
    document.getElementById('stepLabor').dataset.view = 'list';
    document.getElementById('lvTitle').textContent = '노무 계산';
    document.getElementById('lvSub').textContent = '노무 관련 계산을 모아 두었어요.';
    document.getElementById('lvBackText').textContent = '처음 화면';
    window.scrollTo(0, 0);
}

function lvOpen(key) {
    document.getElementById('stepLabor').dataset.view = key;
    document.getElementById('lvTitle').textContent = '연차 계산';
    document.getElementById('lvSub').textContent = '입사일을 넣으면 지금 연차가 몇 개인지, 언제까지 써야 하는지 알려 줘요.';
    document.getElementById('lvBackText').textContent = '처음 화면';
    const sel = document.getElementById('lvFs');
    if (!sel.options.length) {
        for (let m = 1; m <= 12; m++) sel.add(new Option(`${m}월 1일`, String(m)));
        sel.value = '1';
    }
    const at = document.getElementById('lvAt');
    if (!at.value) at.value = lvToday();
    window.scrollTo(0, 0);
    lvCalc();
}

function lvBack() {
    showStep('step2');
}

function lvReset() {
    document.getElementById('lvHire').value = '';
    document.getElementById('lvAt').value = lvToday();
    document.getElementById('lvFiscal').checked = false;
    document.getElementById('lvFs').value = '1';
    const end = document.getElementById('lvEnd');
    if (end) end.value = '';
    const q = document.getElementById('lvQuit');
    if (q) q.open = false;
    lvCalc();
}

// 사용촉진 날짜 (근로기준법 제61조) — 한 묶음(같은 날 끝나는 연차)에 대해
// 1년 이상분: 기한 끝나기 6개월 전부터 10일 안에 1차 촉구, 2개월 전까지 2차 지정
// 1년 미만분: 3개월 전부터 10일 안에 1차, 1개월 전까지 2차 / 1차 뒤에 생긴 것은 1개월 전부터 5일 안에 1차, 10일 전까지 2차
function lvPromoHtml(group) {
    // 2026-12-23 문구: 법 용어(촉구·시기 지정, "1차 촉구 뒤에 생긴 2일") 대신 회사가 할 일을 순서대로, 연차가 생긴 실제 날짜로
    const e = group[0].expire;
    const e1 = lvAddDays(e, 1);
    const one = (from, to) => `<li><b>①</b> <b>${lvDate(from)} ~ ${lvMD(to)}</b> 사이에<br><span>"남은 연차가 며칠이니, 언제 쓸지 알려 달라"고 1차로 서면으로 알려요.</span></li>`;
    const law = group[0].kind === 'month' ? 'm' : 'y';
    const two = until => `<li><b>②</b> 직원이 10일 안에 답하지 않으면, <b>${lvDate(until)}</b>까지<br><span>회사가 연차일을 정해서 2차로 서면으로 알려요.</span>` +
        `<span class="lv-law">${LV_LAW[law].name}<button type="button" class="term-tip" aria-expanded="false" aria-label="법 조항 내용 보기" onclick="lvToggleLaw(event, this, '${law}')">i</button></span></li>`;
    if (group[0].kind === 'month') {
        const s1 = lvSubMonths(e1, 3);
        const later = group.filter(b => b.arise > s1);
        let h = `<div class="lv-promo-item"><p class="lv-promo-head">입사 첫해 연차 <span>(${lvDate(e)}까지 써야 하는 연차)</span></p><ol class="lv-steps">` +
            one(s1, lvAddDays(s1, 9)) + two(lvAddDays(lvSubMonths(e1, 1), -1));
        if (later.length) {
            const s2 = lvSubMonths(e1, 1);
            h += `<li><b>③</b> ${later.map(b => lvMD(b.arise)).join(', ')}에 생긴 연차 ${later.length}일은 ①을 보낸 뒤에 생겨서 한 번 더 알려야 해요.` +
                `<span class="lv-step-sub">· <b>${lvDate(s2)} ~ ${lvMD(lvAddDays(s2, 4))}</b> 사이에: ①과 같은 내용</span>` +
                `<span class="lv-step-sub">· 직원이 답하지 않으면 <b>${lvDate(lvAddDays(e, -10))}</b>까지: ②와 같은 내용</span></li>`;
        }
        return h + '</ol></div>';
    }
    const st = lvSubMonths(e1, 6);
    const amt = group.reduce((x, b) => x + b.amt, 0);
    return `<div class="lv-promo-item"><p class="lv-promo-head">연차 ${lvNum(amt)}일 <span>(${lvDate(e)}까지 써야 하는 연차)</span></p><ol class="lv-steps">` +
        one(st, lvAddDays(st, 9)) + two(lvAddDays(lvSubMonths(e1, 2), -1)) + '</ol></div>';
}

// 결근 안내 — 결과 카드(입사 1년 전일 때만)와 연도별 첫해 줄에만 (2026-12-24 디자인 지시문)
const LV_ABSENT_NOTE = '※ 1년 미만일 때는 한 달 개근할 때마다 1일씩 생겨요. 결근한 달이 있으면 그 달 수만큼 빼 주세요.';
// "5명 미만·단시간 근로자라면?" 안 안내 — 나중에 손보기 쉽게 한곳에
const LV_GUIDE = [
    '※ 상시 근로자 5명 미만 사업장은 연차휴가 규정이 적용되지 않습니다.',
    '※ 주 15시간 이상 단시간 근로자는 시간 비례로 계산해야 해서 아직 반영하지 않았습니다.',
    '※ 출근율이 80% 이상일 때의 개수예요. (입사 1년 이후에 생긴 연차일 때만)',
    '※ 법에서 출근한 것으로 보는 휴가·휴직(출산전후휴가, 육아휴직, 업무상 재해로 쉰 기간 등)은 결근이 아닙니다.'
];

// 남은 기간 막대 — 기한이 여러 개면 연차 묶음마다 막대를 하나씩, 색을 달리해서 (2026-12-24 사용자)
// 시작: 그 연차가 생긴 날(입사 첫해 연차는 입사일), 끝: 쓸 수 있는 마지막 날
const LV_BAR_COLORS = ['#3a5bd9', '#139e86', '#8a55d0'];
function lvBarHtml(list, part, i, many, at, hire) {
    const label = at === lvParse(lvToday()) ? '오늘' : '기준 날짜';
    const exp = part.exp;
    const group = list.filter(b => b.expire === exp && b.arise <= at);
    const start = group.some(b => b.kind === 'month') ? hire : Math.min(...group.map(b => b.arise));
    const span = exp - start;
    const pos = span > 0 ? Math.min(1, Math.max(0, (at - start) / span)) : 1;
    const left = lvDiffDays(at, exp);
    const pct = (pos * 100).toFixed(2);
    const color = LV_BAR_COLORS[i % LV_BAR_COLORS.length];
    const right = (many ? `${lvNum(part.amt)}일 · ` : '') + (left > 0 ? `<b>${left}일</b> 남았어요` : '마지막 날이에요');
    // 왼쪽 끝 가까이면 글자를 막대 왼쪽에 맞춤 (오른쪽 글자와 겹치는 건 그린 뒤 lvFixBarLabel이 봄)
    const labelCls = pos < 0.06 ? ' lv2-at-edge' : '';
    const aria = (many ? `${lvNum(part.amt)}일, ` : '') + (left > 0 ? `${left}일 남음` : '마지막 날');
    return `<div class="lv2-bar" role="img" aria-label="${aria}" style="--bar:${color}">
        <div class="lv2-track"><div class="lv2-past" style="width:${pct}%"></div><div class="lv2-dot-area"><span class="lv2-dot" style="left:${pct}%"></span></div></div>
        <div class="lv2-labels"><span class="lv2-at${labelCls}" style="--p:${pos.toFixed(4)}">${label}</span><span class="lv2-remain">${right}</span></div>
    </div>`;
}

// 동그라미 아래 글자가 오른쪽 "○일 남았어요"와 겹치면 글자를 왼쪽 끝에 붙임 (화면 폭마다 달라서 그린 뒤에 잼)
function lvFixBarLabel() {
    document.querySelectorAll('#lvResult .lv2-labels').forEach(row => {
        const at = row.querySelector('.lv2-at'), rm = row.querySelector('.lv2-remain');
        if (!at || !rm) return;
        at.classList.remove('lv2-at-start');
        const a = at.getBoundingClientRect(), r = rm.getBoundingClientRect();
        if (a.right + 8 > r.left) at.classList.add('lv2-at-start');
    });
}
window.addEventListener('resize', lvFixBarLabel);

function lvCalc() {
    const box = document.getElementById('lvResult');
    const empty = document.getElementById('lvEmpty');
    const fiscal = document.getElementById('lvFiscal').checked;
    document.getElementById('lvFsRow').hidden = !fiscal;
    const hire = lvParse(document.getElementById('lvHire').value);
    const at = lvParse(document.getElementById('lvAt').value) || lvParse(lvToday());
    if (!hire) { box.hidden = true; empty.hidden = false; return; }

    const basis = fiscal ? 'fiscal' : 'hire';
    const fsMonth = Number(document.getElementById('lvFs').value) || 1;
    const endEl = document.getElementById('lvEnd');
    const endRaw = endEl ? lvParse(endEl.value) : null;
    const end = endRaw && endRaw >= hire ? endRaw : null;
    const until = Math.max(lvAddMonths(hire, 12 * 12), lvAddMonths(at, 24), end || 0);
    const all = lvBuckets(hire, basis, fsMonth, until);
    const list = end ? all.filter(b => b.arise <= end) : all;   // 퇴사하면 그 뒤에 생길 연차는 없음
    const hireDay = lvYMD(hire)[2];
    const anniv1 = lvAddMonths(hire, 12);

    // 2026-12-24 새 디자인: 카드는 "지금 쓸 수 있는 연차" 하나만, 나머지는 배경 위에 문장으로
    let html = '';
    const cardNotes = ['※ 연차를 하나도 쓰지 않았다고 보고 계산했습니다.'];
    if (at >= hire && at < anniv1) cardNotes.push(LV_ABSENT_NOTE);
    if (fiscal) cardNotes.push('※ 입사한 해의 연차는 일한 날만큼 나눠서 소수점 첫째 자리까지 보여 줍니다. 어림(올림·반올림 등)은 사업장에서 정하시면 됩니다.');
    const card = (num, right, sum = '') => `<div class="lv2-card">
        <div class="lv2-left"><p class="lv2-q">지금 쓸 수 있는 연차</p><p class="lv2-num">${num}<span>일</span></p>${sum}</div>
        <div class="lv2-right">${right}${cardNotes.map(n => `<p class="lv2-note">${n}</p>`).join('')}</div></div>`;
    const row = (k, v) => `<div class="lv2-row"><p class="lv2-k">${k}</p><div class="lv2-v">${v}</div></div>`;
    if (at < hire) {
        html += card('0', `<p class="lv2-when">기준 날짜가 입사일보다 앞이에요.</p>`);
    } else {
        // 1. 지금 몇 개, 언제까지 (+ 남은 기간 막대)
        const h = lvHeld(list, at);
        let r = '';
        const firstYear = `<p class="lv2-sub">입사 첫해에는 매달 ${hireDay}일에 1일씩 늘어요 (최대 11일).</p>`;
        let firstYearShown = false;
        const many = h.parts.length > 1;
        const color = i => LV_BAR_COLORS[i % LV_BAR_COLORS.length];
        if (!h.total) {
            const first = list.find(b => b.arise > at);
            if (first) r += `<p class="lv2-when"><b>${lvDate(first.arise)}</b>에 첫 연차가 생겨요.</p>`;
        } else {
            // 묶음마다: 언제까지 문장 → 그 막대 → (입사 첫해 연차면) 매달 늘어난다는 문장
            h.parts.forEach((p, i) => {
                r += many
                    ? `<div class="lv2-part"><p class="lv2-when"><b style="color:${color(i)}">${lvNum(p.amt)}일</b>은 <b>${lvDate(p.exp)}</b>까지 써야 해요.</p>`
                    : `<div class="lv2-part"><p class="lv2-when"><b>${lvDate(p.exp)}</b>까지 쓰면 돼요.</p>`;
                r += lvBarHtml(list, p, i, many, at, hire);
                if (at < anniv1 && list.some(b => b.kind === 'month' && b.expire === p.exp)) { r += firstYear; firstYearShown = true; }
                r += '</div>';
            });
        }
        if (at < anniv1 && !firstYearShown) r += firstYear;
        // 큰 숫자 아래: 묶음이 여럿이면 어떻게 더해졌는지 (예: 10일 + 12.2일)
        const sum = many ? `<p class="lv2-sum">${h.parts.map((p, i) => `<b style="color:${color(i)}">${lvNum(p.amt)}일</b>`).join(' + ')}</p>` : '';
        html += card(lvNum(h.total), r, sum);

        // 2. 다음 연차 / 3. 안 쓰고 남으면 — 카드 없이 문장 두 줄
        let rows = '';
        const next = list.find(b => b.arise > at);
        if (!next && end) rows += row('다음 연차', `<p>마지막 근무일(${lvDate(end)}) 뒤라 더 생기지 않아요.</p>`);
        if (next) {
            const amt = next.formula ? `${(Math.round(next.amt * 10) / 10).toFixed(1)}일` : `${lvNum(next.amt)}일`;
            rows += row('다음 연차', `<p><b>${lvDate(next.arise)}</b>에 <b>${amt}</b> 생겨요.</p>` +
                (next.formula ? `<p class="lv-small">입사한 해에 일한 날만큼 나눠서 줘요 (${next.formula})</p>` : ''));
        }
        if (h.total) {
            // 수당이 생기는 날부터 3년 안 (임금채권 소멸시효) — 2026-12-22 사용자 지정 문구
            const lines = h.parts.map((p, i) => {
                const from = lvAddDays(p.exp, 1);
                const to = lvAddDays(lvAddMonths(from, 36), -1);
                return (h.parts.length > 1 ? `<b style="color:${LV_BAR_COLORS[i % LV_BAR_COLORS.length]}">${lvNum(p.amt)}일</b>은 ` : '') + `<b>${lvDate(from)}</b>에서 <b>${lvDate(to)}</b> 사이에`;
            });
            rows += row('안 쓰고 남으면', `<p>${lines.join(', ')} 연차 수당을 줘야 해요.</p>`);
        }
        if (rows) html += `<div class="lv2-rows">${rows}</div>`;
    }
    html += '<div class="lv2-folds-top"></div>';

    // 접어 두는 것들
    const held = at >= hire ? lvHeld(list, at) : { parts: [] };
    // 사용촉진: 지금 가진 연차 묶음 (없으면 다음에 생길 묶음)
    let groups = held.parts.map(p => list.filter(b => b.expire === p.exp));
    if (!groups.length) {
        const nx = list.find(b => b.arise > at);
        if (nx) groups = [list.filter(b => b.expire === nx.expire)];
    }
    if (groups.length) {
        html += `<details class="lv-more"><summary>연차 사용촉진 (연차수당 미발생)</summary>
            <p class="lv-small">직원이 연차를 다 쓸 수 있도록, 회사가 아래 날짜에 서면으로 알려 주세요.<br>이렇게 알렸는데도 쓰지 않은 연차는 수당을 주지 않아도 돼요.</p>
            ${groups.map(lvPromoHtml).join('')}${lvDocBlock(groups, hire)}</details>`;
    }

    // 퇴사하면?
    let quit = '';
    if (end) {
        const left = lvHeld(list, end).total;
        quit += `<p class="lv-s">퇴사 때 정산할 연차 <b>${lvNum(left)}일</b> <span class="lv-small">(하나도 안 썼다면)</span></p>`;
        const miss = all.find(b => b.arise > end);
        if (miss && miss.arise === lvAddDays(end, 1)) {
            quit += `<p class="lv-s lv-warn">하루 차이로 ${lvDate(miss.arise)}에 생길 ${lvNum(miss.amt)}일은 생기지 않아요. 연차는 생기는 날에 다니고 있어야 생겨요.</p>`;
        }
        if (fiscal) {
            const sum = l => l.filter(b => b.arise <= end).reduce((x, b) => x + b.amt, 0);
            const diff = sum(lvBuckets(hire, 'hire', fsMonth, end)) - sum(list);
            if (diff > 1e-9) quit += `<p class="lv-s lv-warn">입사일 기준으로 계산한 것보다 ${lvNum(diff)}일 적어서, 그만큼 더 정산해야 해요.</p>`;
        }
    }
    // 퇴사하면? — 날짜 칸이 들어 있어서 다시 그리지 않고 결과 부분만 바꿈
    // (통째로 다시 그리면 달력을 여는 중에 칸이 새로 만들어져 날짜를 고를 수 없었음 — 2026-12-23)
    const htmlTop = html;
    html = '';

    // 연도별로 모두 보기
    // 2017-05-29 이전 입사자는 1년 미만 월 단위 연차(최대 11일)가 없던 때라 표·총일수에서 뺌 (2017.11.28 개정 부칙) — 2026-12-29 사용자 지시
    const preMonthLaw = hire <= Date.UTC(2017, 4, 29);
    const months = preMonthLaw ? [] : all.filter(b => b.kind === 'month');
    let rows = '';
    // 연차수당 청구기간: 사용 기한 다음 날부터 3년 (임금채권 소멸시효) — 2026-12-23 사용자 요청
    const lvDot = t => { const [y, m, d] = lvYMD(t); return `${y}.${m}.${d}`; };
    const claimEnd = exp => lvAddDays(lvAddMonths(lvAddDays(exp, 1), 36), -1);
    const payTerm = exp => `${lvDot(lvAddDays(exp, 1))}<br>~ ${lvDot(claimEnd(exp))}`;
    // 합계 기준일: 퇴사일을 넣었으면 퇴사일, 아니면 기준 날짜 — 2026-12-29
    const upto = end || at;
    const old = exp => claimEnd(exp) < upto;   // 청구기간이 이미 끝난 줄 → 흐리게, 처음엔 접어 둠
    let oldCount = 0;
    const tr = (isOld, cls, inner) => { if (isOld) oldCount++; return `<tr class="${[cls, isOld ? 'lv2-tr-old' : ''].filter(Boolean).join(' ')}"${isOld ? ' hidden' : ''}>${inner}</tr>`; };
    if (months.length) {
        const o = old(months[0].expire);
        rows += tr(o, '', `<td>${lvFmt(months[0].arise)}<br>~ ${lvFmt(months[months.length - 1].arise)}</td><td>매달 ${hireDay}일에 1일씩<br><b>최대 ${months.length}일</b></td><td>${payTerm(months[0].expire)}</td>`);
        rows += `<tr class="lv2-tr-note${o ? ' lv2-tr-old' : ''}"${o ? ' hidden' : ''}><td colspan="3">${LV_ABSENT_NOTE}</td></tr>`;   // 첫해 줄엔 늘
    }
    // 기준 날짜까지 생긴 것 + 다음 1개는 모두 보여 줌 (오래 다닌 사람도 지금까지 나오게, 최소 10줄) — 2026-12-29
    const yearsAll = all.filter(b => b.kind === 'year');
    const shown = Math.max(10, yearsAll.filter(b => b.arise <= at).length + 1);
    yearsAll.slice(0, shown).forEach(b => {
        const amt = b.formula ? `${(Math.round(b.amt * 10) / 10).toFixed(1)}일` : `${lvNum(b.amt)}일`;
        rows += tr(old(b.expire), '', `<td>${lvFmt(b.arise)}</td><td><b>${amt}</b>${b.formula ? ` <span class="lv-small">(${b.formula})</span>` : ''}</td><td>${payTerm(b.expire)}</td>`);
    });
    // 오래 다닌 사람: 청구기간이 끝난 줄은 처음엔 숨기고 [더 보기] — 2026-12-29 사용자 요청 (폰에서 너무 길어서)
    const moreRow = oldCount ? `<tr class="lv2-tr-more"><td colspan="3"><button type="button" class="lv2-more-btn" onclick="const t=this.closest('tbody');t.querySelectorAll('.lv2-tr-old').forEach(r=>r.hidden=false);this.closest('tr').remove()">청구기간이 끝난 연차 ${oldCount}줄 더 보기</button></td></tr>` : '';
    // 합계 두 줄 — 퇴직 때 빠진 연차가 있는지 확인용 (2026-12-29 사용자 요청)
    const got = list.filter(x => x.arise <= upto && !(preMonthLaw && x.kind === 'month'));
    const r1 = v => Math.round(v * 10) / 10;
    const total = r1(got.reduce((t, x) => t + x.amt, 0));
    // 회계연도일 때 비교용: 같은 날까지 입사일 기준으로 센 총일수 (사실만, 정산 문장은 노무사님 확인 전이라 안 넣음 — 2026-12-30)
    const hireTotal = fiscal ? r1(lvBuckets(hire, 'hire', fsMonth, upto).filter(x => x.arise <= upto && !(preMonthLaw && x.kind === 'month')).reduce((t, x) => t + x.amt, 0)) : 0;
    const claim = r1(got.filter(x => !old(x.expire)).reduce((t, x) => t + x.amt, 0));
    const totals = got.length ? `<div class="lv2-totals">
            <p>입사일부터 ${lvDate(upto)}까지 생긴 연차: <b>총 ${lvNum(total)}일</b></p>
            <p>이 중 아직 수당을 청구할 수 있는 연차: <b>${lvNum(claim)}일</b></p>
            ${fiscal ? `<p>입사일 기준으로 세면 <b>${lvNum(hireTotal)}일</b>이에요.</p>` : ''}
            <p class="lv-small">청구기간(3년)이 끝나지 않은 연차예요. 아직 쓸 수 있는 연차도 들어 있어요. 쓴 연차는 빼지 않았어요.</p>
            ${hire <= Date.UTC(2011, 5, 30) ? '<p class="lv-small">2011년 7월 전에는 회사 규모에 따라 연차 규정이 달랐어요. 오래전 연차 일수는 실제와 다를 수 있어요.</p>' : ''}
        </div>` : '';
    html += `<details class="lv-more"><summary>연도별로 모두 보기</summary>
        <table class="lv-list-table"><thead><tr><th>생기는 날</th><th>연차</th><th>연차수당 청구기간</th></tr></thead><tbody>${moreRow}${rows}</tbody></table>
        ${totals}
        <p class="lv-small">그 뒤로도 2년마다 1일씩 늘어 최대 25일까지 생겨요.</p></details>`;

    // 5명 미만·단시간 근로자라면? — 흩어져 있던 ※ 안내를 모음 (문구는 LV_GUIDE에서 고침)
    html += `<details class="lv-more"><summary>5명 미만·단시간 근로자라면?</summary>
        <div class="lv2-guide">${LV_GUIDE.map(n => `<p>${n}</p>`).join('')}</div></details>`;

    if (!document.getElementById('lvQuit')) {
        box.innerHTML = `<div id="lvTop"></div>
            <details class="lv-more" id="lvQuit"><summary>퇴사하면?</summary>
                <label class="xp-label" for="lvEnd">마지막 근무일</label>
                <input type="date" id="lvEnd" class="xp-input">
                <div id="lvQuitOut"></div></details>
            <div id="lvBottom"></div>`;
    }
    // 펼쳐 둔 것은 다시 그려도 펼친 채로
    const put = (id, h) => {
        const el = document.getElementById(id);
        const openNow = [...el.querySelectorAll('details')].map(d => d.open);
        el.innerHTML = h;
        el.querySelectorAll('details').forEach((d, i) => { if (openNow[i]) d.open = true; });
    };
    put('lvTop', htmlTop);
    lvFixBarLabel();
    put('lvBottom', html);
    document.getElementById('lvQuitOut').innerHTML = quit;
    if (end) document.getElementById('lvQuit').open = true;
    box.hidden = false;
    empty.hidden = true;
}

document.addEventListener('DOMContentLoaded', () => {
    const st = document.getElementById('stepLabor');
    if (!st) return;
    const ids = '#lvHire, #lvAt, #lvFs, #lvFiscal, #lvEnd';
    st.addEventListener('change', e => { if (e.target.matches(ids)) lvCalc(); });
    st.addEventListener('input', e => {
        if (!e.target.matches(ids)) return;
        // 퇴사일 칸은 결과 안에 있어서 다시 그리면 입력 중 커서가 사라짐 → 날짜가 다 찼을 때만
        if (e.target.id === 'lvEnd' && !lvParse(e.target.value)) return;
        lvCalc();
        if (e.target.id === 'lvEnd') document.getElementById('lvEnd').focus();
    });
});


// ---------- 사용촉진 서면 (PDF·워드) — 2026-12-23 ----------
// 법으로 정한 양식은 없음 → 꼭 필요한 것만: 남은 연차, 사용 기한, 회신 기한, 받은 확인, 회신란
// 칸은 모두 선택. 비우면 출력해서 손으로 적을 수 있게 빈 줄로 나옴
const lvDocState = { sel: '', name: '', company: '', used: '', date: '' };
let lvDocList = [];
let lvDocHire = null;

// 회신 기한: 서면을 받은 날부터 10일 이내 (받은 날은 빼고 셈 → 받은 날 + 10일)
// ※ 노무사님 확인 대기 — 셈법이 바뀌면 여기만 고치면 됨
function lvReplyDue(sendDate) { return lvAddDays(sendDate, 10); }

function lvEsc(v) {
    return String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// 사용촉진 묶음마다 1차·2차 서면
function lvDocItems(groups) {
    const items = [];
    groups.forEach(g => {
        const e = g[0].expire;
        const e1 = lvAddDays(e, 1);
        if (g[0].kind === 'month') {
            const s1 = lvSubMonths(e1, 3);
            const early = g.filter(b => b.arise <= s1);
            const later = g.filter(b => b.arise > s1);
            const d2 = lvAddDays(lvSubMonths(e1, 1), -1);
            if (early.length) {
                items.push({ key: `m1-${e}`, stage: 1, title: '입사 첫해 연차', days: early.length, expire: e, from: s1, to: lvAddDays(s1, 9), deadline: d2 });
                items.push({ key: `m2-${e}`, stage: 2, title: '입사 첫해 연차', days: early.length, expire: e, deadline: d2 });
            }
            if (later.length) {
                const s2 = lvSubMonths(e1, 1);
                const d3 = lvAddDays(e, -10);
                const t = `입사 첫해 연차 중 ${later.map(b => lvMD(b.arise)).join(', ')}에 생긴 ${later.length}일`;
                items.push({ key: `l1-${e}`, stage: 1, title: t, days: later.length, expire: e, from: s2, to: lvAddDays(s2, 4), deadline: d3 });
                items.push({ key: `l2-${e}`, stage: 2, title: t, days: later.length, expire: e, deadline: d3 });
            }
        } else {
            const st = lvSubMonths(e1, 6);
            const amt = g.reduce((x, b) => x + b.amt, 0);
            const d2 = lvAddDays(lvSubMonths(e1, 2), -1);
            const t = `연차 ${lvNum(amt)}일`;
            items.push({ key: `y1-${e}`, stage: 1, title: t, days: amt, expire: e, from: st, to: lvAddDays(st, 9), deadline: d2 });
            items.push({ key: `y2-${e}`, stage: 2, title: t, days: amt, expire: e, deadline: d2 });
        }
    });
    return items;
}

function lvDocDefaultDate(it) {
    if (it.stage === 2) return it.deadline;
    const today = lvParse(lvToday());
    return today >= it.from && today <= it.to ? today : it.from;
}

function lvDocCurrent() {
    let it = lvDocList.find(x => x.key === lvDocState.sel);
    if (!it) { it = lvDocList[0]; lvDocState.sel = it ? it.key : ''; lvDocState.date = ''; }
    return it;
}

function lvDocBlock(groups, hire) {
    lvDocList = lvDocItems(groups);
    lvDocHire = hire;
    if (!lvDocList.length) return '';
    return `<div class="lv-doc" id="lvDocBox">${lvDocInner()}</div>`;
}

function lvDocInner() {
    const it = lvDocCurrent();
    const date = lvParse(lvDocState.date) || lvDocDefaultDate(it);
    const opts = lvDocList.map(x => `<option value="${x.key}"${x.key === it.key ? ' selected' : ''}>${lvEsc(x.title)} · ${x.stage === 1 ? '1차 (날짜를 알려 달라는 서면)' : '2차 (회사가 날짜를 정하는 서면)'}</option>`).join('');
    let info;
    if (it.stage === 1) {
        info = `<p class="lv-small">직원 답변 기한: <b>${lvDate(lvReplyDue(date))}</b>까지 (받은 날부터 10일)</p>`;
        if (date < it.from || date > it.to) info += `<p class="lv-small lv-warn">법에서 정한 기간(${lvDate(it.from)} ~ ${lvMD(it.to)}) 밖이에요.</p>`;
    } else {
        info = `<p class="lv-small">직원이 답하지 않았을 때 보내요. ${lvDate(it.deadline)}까지 보내야 해요.</p>`;
        if (date > it.deadline) info += `<p class="lv-small lv-warn">${lvDate(it.deadline)}이 지났어요.</p>`;
    }
    return `<p class="lv-doc-title">서면 받기</p>
        <label class="xp-label" for="lvDocSel">어떤 서면</label>
        <select id="lvDocSel" class="xp-input" onchange="lvDocSet('sel', this.value)">${opts}</select>
        <div class="lv-doc-grid">
            <div><label class="xp-label" for="lvDocName">직원 이름</label><input type="text" id="lvDocName" class="xp-input" value="${lvEsc(lvDocState.name)}" oninput="lvDocState.name=this.value"></div>
            <div><label class="xp-label" for="lvDocCompany">회사 이름</label><input type="text" id="lvDocCompany" class="xp-input" value="${lvEsc(lvDocState.company)}" oninput="lvDocState.company=this.value"></div>
            <div><label class="xp-label" for="lvDocUsed">이미 쓴 연차</label><input type="text" inputmode="decimal" id="lvDocUsed" class="xp-input" placeholder="일" value="${lvEsc(lvDocState.used)}" oninput="lvDocState.used=this.value"></div>
            <div><label class="xp-label" for="lvDocDate">보내는 날짜</label><input type="date" id="lvDocDate" class="xp-input" value="${lvFmt(date)}" onchange="lvDocSet('date', this.value)"></div>
        </div>
        ${info}
        <p class="lv-small">비워 둔 칸은 빈 줄로 나와요. 출력해서 손으로 적어도 돼요.</p>
        ${lvIsTouch() ? `<div class="lv-doc-btns">
            <button type="button" class="lv-doc-btn" onclick="lvDocPdf()">PDF 받기</button>
        </div>
        <p class="lv-small">워드·한글 파일은 PC에서 받을 수 있어요.</p>` : `<div class="lv-doc-btns">
            <button type="button" class="lv-doc-btn" onclick="lvDocPdf()">PDF 받기</button>
            <button type="button" class="lv-doc-btn" onclick="lvDocWord()">워드 받기</button>
            <button type="button" class="lv-doc-btn" onclick="lvDocHangul('hwp', this)">한글 받기 (.hwp)</button>
            <button type="button" class="lv-doc-btn" onclick="lvDocHangul('hwpx', this)">한글 받기 (.hwpx)</button>
        </div>
        <p class="lv-small">옛날 한글은 .hwp, 한글 2014 이후는 둘 다 열려요.</p>`}`;
}

function lvDocSet(k, v) {
    lvDocState[k] = v;
    if (k === 'sel') lvDocState.date = '';
    const box = document.getElementById('lvDocBox');
    if (box) box.innerHTML = lvDocInner();
}

// 서면 내용을 한 가지 모양(블록 목록)으로 만들고, 이걸 PDF용 HTML과 워드 파일 양쪽으로 그림
function lvDocModel() {
    const it = lvDocCurrent();
    const date = lvParse(lvDocState.date) || lvDocDefaultDate(it);
    const name = lvDocState.name.trim();
    const company = lvDocState.company.trim();
    const usedRaw = lvDocState.used.replace(/[^0-9.]/g, '');
    const used = usedRaw === '' ? null : Number(usedRaw);
    const B = n => ({ blank: n });
    const days = lvNum(it.days);
    const left = used === null || isNaN(used) ? null : Math.max(0, it.days - used);
    const info = [
        [{ th: '성명' }, { r: name ? [name] : [] }, { th: '입사일' }, { r: [lvDate(lvDocHire)] }],
        [{ th: '생긴 연차' }, { r: [`${days}일`] }, { th: '이미 쓴 연차' }, { r: used === null || isNaN(used) ? [B(4), '일'] : [`${lvNum(used)}일`] }],
        [{ th: '남은 연차' }, { r: left === null ? [B(4), '일'] : [{ t: `${lvNum(left)}일`, b: true }] }, { th: '사용 기한' }, { r: [{ t: `${lvDate(it.expire)}까지`, b: true }] }]
    ];
    const sign = [
        { k: 'right', r: [`알린 날짜: ${lvDate(date)}`] },
        { k: 'right', r: company ? [`회사: ${company}`, '   (인)'] : ['회사: ', B(12), '   (인)'] },
        { k: 'gap' },
        { k: 'box', r: ['위 안내를 받았습니다.   받은 날짜: ', B(10), '   성명: ', B(8), ' (서명)'] }
    ];
    const rows = n => {
        const r = [[{ th: '순번' }, { th: '사용할 날짜 (기간으로 적어도 돼요)' }, { th: '일수' }]];
        for (let i = 1; i <= n; i++) r.push([{ r: [String(i)], c: true }, { r: [] }, { r: [] }]);
        return { k: 'table', w: [12, 68, 20], rows: r };
    };
    if (it.stage === 1) {
        const due = lvReplyDue(date);
        return {
            file: `연차 사용촉진 1차 안내${name ? '_' + name : ''}`,
            blocks: [
                { k: 'title', t: '연차휴가 사용 촉진 안내 (1차)' },
                { k: 'sub', t: '근로기준법 제61조에 따른 안내입니다.' },
                { k: 'table', w: [18, 32, 18, 32], rows: info },
                { k: 'p', r: ['1. 위와 같이 아직 사용하지 않은 연차휴가가 있습니다. 사용할 날짜를 정해 아래 회신란에 적어 ', { t: `${lvDate(due)}까지`, b: true }, ' 회사에 제출해 주세요.'] },
                { k: 'p', r: [`2. 이 날까지 사용할 날짜를 알려 주지 않으면, 회사가 사용할 날짜를 정해 ${lvDate(it.deadline)}까지 서면으로 알려 드립니다.`] },
                { k: 'p', r: [`3. 이 안내를 받았음에도 사용 기한(${lvDate(it.expire)})까지 사용하지 않은 연차휴가는 소멸되며, 근로기준법 제61조에 따라 연차수당이 지급되지 않습니다.`] },
                ...sign,
                { k: 'cut', t: '✂  아래를 적어서 회사에 제출해 주세요' },
                { k: 'h2', t: '연차휴가 사용 날짜 회신' },
                { k: 'p', r: ['회신 기한: ', { t: `${lvDate(due)}까지`, b: true }, '      성명: ', name ? name : B(8)] },
                rows(6),
                { k: 'right', r: ['제출한 날짜: ', B(10), '   성명: ', B(8), ' (서명)'] }
            ]
        };
    }
    return {
        file: `연차 사용촉진 2차 안내${name ? '_' + name : ''}`,
        blocks: [
            { k: 'title', t: '연차휴가 사용 날짜 지정 안내 (2차)' },
            { k: 'sub', t: '근로기준법 제61조에 따른 안내입니다.' },
            { k: 'table', w: [18, 32, 18, 32], rows: info },
            { k: 'p', r: ['1. 연차휴가 사용 날짜를 알려 달라고 서면으로 안내했으나 회신 기한까지 알려 주지 않아, 회사가 아래와 같이 사용할 날짜를 정해 알려 드립니다.'] },
            rows(8),
            { k: 'p', r: [`2. 위 날짜에 연차휴가를 사용해 주세요. 이 안내를 받았음에도 사용 기한(${lvDate(it.expire)})까지 사용하지 않은 연차휴가는 소멸되며, 근로기준법 제61조에 따라 연차수당이 지급되지 않습니다.`] },
            ...sign
        ]
    };
}

// ----- PDF용 HTML -----
function lvDocRunsHtml(runs) {
    const t = v => lvEsc(v).replace(/ {2,}/g, m => '&nbsp;'.repeat(m.length));  // 띄어 쓴 칸 간격 유지
    return runs.map(x => typeof x === 'string' ? t(x)
        : x.blank ? `<span class="ln-blank" style="width:${x.blank * 0.62}em"></span>`
        : x.b ? `<b>${t(x.t)}</b>` : t(x.t)).join('');
}
function lvDocHtml(m) {
    return '<div class="ln-doc">' + m.blocks.map(b => {
        if (b.k === 'title') return `<h1>${lvEsc(b.t)}</h1>`;
        if (b.k === 'sub') return `<p class="ln-sub">${lvEsc(b.t)}</p>`;
        if (b.k === 'h2') return `<h2>${lvEsc(b.t)}</h2>`;
        if (b.k === 'p') return `<p>${lvDocRunsHtml(b.r)}</p>`;
        if (b.k === 'right') return `<p class="ln-right">${lvDocRunsHtml(b.r)}</p>`;
        if (b.k === 'box') return `<p class="ln-box">${lvDocRunsHtml(b.r)}</p>`;
        if (b.k === 'gap') return '<div class="ln-gap"></div>';
        if (b.k === 'cut') return `<p class="ln-cut">${lvEsc(b.t)}</p>`;
        if (b.k === 'table') {
            const cols = b.w.map(w => `<col style="width:${w}%">`).join('');
            return `<table class="ln-table"><colgroup>${cols}</colgroup>` + b.rows.map(r => '<tr>' + r.map(c =>
                c.th !== undefined ? `<th>${lvEsc(c.th)}</th>` : `<td${c.c ? ' class="ln-c"' : ''}>${lvDocRunsHtml(c.r)}</td>`).join('') + '</tr>').join('') + '</table>';
        }
        return '';
    }).join('') + '</div>';
}

function lvDocPdf() {
    const m = lvDocModel();
    document.getElementById('printArea').innerHTML = lvDocHtml(m);
    pdfDnWorkers = [];
    lastPdfRender = null;
    showPdfPreview(m.file);
    document.getElementById('pdfDnToggleRow').style.display = 'none';
}

// ----- 워드(.docx) — 외부 라이브러리 없이 직접 만듦 (압축 안 한 zip) -----
function lvXml(v) { return String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function lvDocRunsXml(runs, base) {
    base = base || '';
    return runs.map(x => {
        if (typeof x === 'string') x = { t: x };
        if (x.blank) return `<w:r><w:rPr>${base}<w:u w:val="single"/></w:rPr><w:t xml:space="preserve">${' '.repeat(x.blank * 2)}</w:t></w:r>`;
        return `<w:r><w:rPr>${base}${x.b ? '<w:b/>' : ''}</w:rPr><w:t xml:space="preserve">${lvXml(x.t)}</w:t></w:r>`;
    }).join('');
}
function lvDocXml(m) {
    const W = 9638; // A4 폭 − 여백 2cm×2 (twip)
    const para = (runs, ppr, rpr) => `<w:p><w:pPr>${ppr || ''}</w:pPr>${lvDocRunsXml(runs, rpr)}</w:p>`;
    const body = m.blocks.map(b => {
        if (b.k === 'title') return para([{ t: b.t, b: true }], '<w:jc w:val="center"/><w:spacing w:after="60"/>', '<w:sz w:val="36"/>');
        if (b.k === 'sub') return para([b.t], '<w:jc w:val="center"/><w:spacing w:after="240"/>', '<w:color w:val="666666"/><w:sz w:val="18"/>');
        if (b.k === 'h2') return para([{ t: b.t, b: true }], '<w:jc w:val="center"/><w:spacing w:before="120" w:after="120"/>', '<w:sz w:val="28"/>');
        if (b.k === 'p') return para(b.r, '<w:spacing w:before="120" w:after="60"/>');
        if (b.k === 'right') return para(b.r, '<w:jc w:val="right"/><w:spacing w:before="80"/>');
        if (b.k === 'box') return para(b.r, '<w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="999999"/><w:left w:val="single" w:sz="4" w:space="4" w:color="999999"/><w:bottom w:val="single" w:sz="4" w:space="4" w:color="999999"/><w:right w:val="single" w:sz="4" w:space="4" w:color="999999"/></w:pBdr><w:spacing w:before="120"/>', '<w:sz w:val="19"/>');
        if (b.k === 'gap') return '<w:p/>';
        if (b.k === 'cut') return para([b.t], '<w:pBdr><w:top w:val="dashed" w:sz="6" w:space="6" w:color="888888"/></w:pBdr><w:jc w:val="center"/><w:spacing w:before="360" w:after="120"/>', '<w:color w:val="666666"/><w:sz w:val="18"/>');
        if (b.k === 'table') {
            const ws = b.w.map(w => Math.round(W * w / 100));
            const bd = s => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="555555"/>`;
            let x = `<w:tbl><w:tblPr><w:tblW w:w="${W}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(bd).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${ws.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>`;
            b.rows.forEach(r => {
                x += '<w:tr><w:trPr><w:trHeight w:val="480"/></w:trPr>';
                r.forEach((c, i) => {
                    const th = c.th !== undefined;
                    x += `<w:tc><w:tcPr><w:tcW w:w="${ws[i]}" w:type="dxa"/>${th ? '<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/>' : ''}<w:vAlign w:val="center"/></w:tcPr>` +
                        para(th ? [{ t: c.th, b: true }] : c.r, (th || c.c) ? '<w:jc w:val="center"/><w:spacing w:after="0"/>' : '<w:spacing w:after="0"/>') + '</w:tc>';
                });
                x += '</w:tr>';
            });
            return x + '</w:tbl>';
        }
        return '';
    }).join('');
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`;
}

const LV_CRC = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function lvCrc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = LV_CRC[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function lvZip(files) {
    const enc = new TextEncoder();
    const now = new Date();
    const dt = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    const tm = (now.getHours() << 11) | (now.getMinutes() << 5);
    const parts = [], central = [];
    let offset = 0;
    files.forEach(f => {
        const name = enc.encode(f.name), data = enc.encode(f.text), crc = lvCrc32(data);
        const h = new DataView(new ArrayBuffer(30));
        h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
        h.setUint16(10, tm, true); h.setUint16(12, dt, true); h.setUint32(14, crc, true);
        h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
        parts.push(new Uint8Array(h.buffer), name, data);
        const c = new DataView(new ArrayBuffer(46));
        c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
        c.setUint16(12, tm, true); c.setUint16(14, dt, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
        c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
        central.push(new Uint8Array(c.buffer), name);
        offset += 30 + name.length + data.length;
    });
    const cdSize = central.reduce((x, u) => x + u.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

function lvDocxBlob(m) {
    const ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>';
    const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
    const drels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
    const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="맑은 고딕" w:hAnsi="맑은 고딕" w:eastAsia="맑은 고딕" w:cs="맑은 고딕"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="en-US" w:eastAsia="ko-KR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>';
    return lvZip([
        { name: '[Content_Types].xml', text: ct },
        { name: '_rels/.rels', text: rels },
        { name: 'word/_rels/document.xml.rels', text: drels },
        { name: 'word/styles.xml', text: styles },
        { name: 'word/document.xml', text: lvDocXml(m) }
    ]);
}

// 휴대폰은 공유 창(파일에 저장·카톡 등), PC는 바로 내려받기 — PDF 저장과 같은 방식
function lvIsTouch() { return window.matchMedia('(pointer: coarse)').matches; }

function lvDocWord() {
    const m = lvDocModel();
    lvDocSave(new File([lvDocxBlob(m)], `${m.file}.docx`, { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), m.file);
}

function lvDocSave(file, title) {
    if (lvIsTouch() && navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title }).catch(() => {});
        return;
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}


// ----- 한글 파일 (2026-12-24) -----
// 공개 부품 rhwp(MIT, lib/rhwp/)로 브라우저 안에서 .hwp/.hwpx를 만듦. 서버로 보내지 않음.
// 부품이 커서(약 30MB) PC에서 한글 단추를 처음 누를 때만 내려받음. 폰에는 단추를 두지 않음.
// rhwp는 화면용 class 꾸밈을 못 읽어서, 꾸밈을 글 안에 직접 적은 HTML을 따로 만듦
function lvDocHwpHtml(m) {
    const E = lvEsc;
    const t = v => E(v).replace(/ {2,}/g, s => '&nbsp;'.repeat(s.length));
    const runs = rs => rs.map(x => typeof x === 'string' ? t(x)
        : x.blank ? '_'.repeat(Math.max(4, Math.round(x.blank * 0.9)))
        : x.b ? `<b>${t(x.t)}</b>` : t(x.t)).join('');
    const P = (st, h) => `<p style="font-family:'맑은 고딕';font-size:10.5pt;margin:0;${st}">${h}</p>`;
    const cell = 'border:0.4pt solid #000000;padding:2pt 5pt;font-size:10.5pt;height:22pt;';
    return m.blocks.map(b => {
        if (b.k === 'title') return P('text-align:center;margin-bottom:4pt;', `<span style="font-size:17pt;font-weight:bold;">${E(b.t)}</span>`);
        if (b.k === 'sub') return P('text-align:center;color:#555555;font-size:10pt;margin-bottom:10pt;', E(b.t));
        if (b.k === 'h2') return P('text-align:center;margin-top:8pt;margin-bottom:6pt;', `<span style="font-size:13pt;font-weight:bold;">${E(b.t)}</span>`);
        if (b.k === 'p') return P('margin-top:8pt;line-height:160%;', runs(b.r));
        if (b.k === 'right') return P('text-align:right;margin-top:6pt;', runs(b.r));
        if (b.k === 'box') return `<table border="1" cellspacing="0" style="border-collapse:collapse;width:100%;margin-top:10pt;"><tr><td style="border:0.4pt solid #000000;padding:6pt;"><p style="margin:0;">${runs(b.r)}</p></td></tr></table>`;
        if (b.k === 'gap') return P('', '&nbsp;');
        if (b.k === 'cut') return P('text-align:center;margin-top:14pt;margin-bottom:6pt;color:#555555;', '- - - - - - - -  ' + E(b.t) + '  - - - - - - - -');
        if (b.k === 'table') {
            const w = b.w;
            const cols = w.map(x => `<col width="${x}%">`).join('');
            return `<table border="1" cellspacing="0" style="border-collapse:collapse;width:100%;margin-top:6pt;">${cols}` + b.rows.map(r => '<tr>' + r.map((c, i) =>
                c.th !== undefined ? `<td width="${w[i]}%" style="${cell}"><p style="text-align:center;margin:0;"><b>${E(c.th)}</b></p></td>`
                : `<td width="${w[i]}%" style="${cell}"><p style="margin:0;${c.c ? 'text-align:center;' : ''}">${runs(c.r) || '&nbsp;'}</p></td>`).join('') + '</tr>').join('') + '</table>';
        }
        return '';
    }).join('');
}

let lvRhwp = null;
async function lvDocHangul(kind, btn) {
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = lvRhwp ? '만드는 중…' : '처음 한 번 준비 중…';
    try {
        if (!lvRhwp) {
            const mod = await import('./lib/rhwp/rhwp.js');
            await mod.default();
            lvRhwp = mod;
        }
        const m = lvDocModel();
        const doc = lvRhwp.HwpDocument.createEmpty();
        doc.createBlankDocument();
        doc.pasteHtml(0, 0, 0, lvDocHwpHtml(m));
        // 줄 나눔을 글자 단위 → 어절(낱말) 단위로: '제61조'가 줄 끝에서 갈라지지 않게
        // 붙여 넣은 표는 칸 너비가 똑같이 나뉘어서, 서면에 정한 칸 비율(b.w)로 다시 맞춤
        const tables = m.blocks.filter(b => b.k === 'table' || b.k === 'box');   // 상자(box)도 한글에선 1칸 표
        let t = 0;
        for (let i = 0, n = doc.getParagraphCount(0); i < n; i++) {
            try { doc.applyParaFormat(0, i, '{"koreanBreakUnit":0}'); } catch (e) { /* 표 문단 등은 건너뜀 */ }
            let isTable = true;
            try { doc.getTableProperties(0, i, 0); } catch (e) { isTable = false; }
            if (!isTable) continue;
            const tb = tables[t++];
            if (!tb || tb.k !== 'table') continue;
            const w = tb.w;
            try {
                const cur = w.map((_, c) => JSON.parse(doc.getCellProperties(0, i, 0, c)).width);
                const total = cur.reduce((a, x) => a + x, 0);
                const delta = w.map((x, c) => Math.round(total * x / 100) - cur[c]);
                const list = [];
                for (let r = 0; r < tb.rows.length; r++) delta.forEach((d, c) => { if (d) list.push({ cellIdx: r * w.length + c, widthDelta: d }); });
                doc.resizeTableCells(0, i, 0, JSON.stringify(list));
            } catch (e) { /* 너비 조절이 안 되면 똑같은 너비로 둠 */ }
        }
        const bytes = kind === 'hwp' ? doc.exportHwp() : doc.exportHwpx();
        if (doc.free) doc.free();
        const type = kind === 'hwp' ? 'application/x-hwp' : 'application/hwp+zip';
        lvDocSave(new File([bytes], `${m.file}.${kind}`, { type }), m.file);
    } catch (e) {
        alert('한글 파일을 만들지 못했어요. PDF나 워드로 받아 주세요.');
    } finally {
        btn.disabled = false;
        btn.textContent = label;
    }
}

// ② 회사가 연차일을 정하는 근거 — 화면엔 조항 이름만, i를 누르면 쉬운 말 요지 + 법령 사이트 링크 (2026-12-23)
const LV_LAW = {
    y: { name: '근로기준법 제61조 제1항 제2호', url: 'https://www.law.go.kr/법령/근로기준법/제61조',
         text: '직원이 1차 서면을 받고 10일 안에 사용 날짜를 알려 주지 않으면, 회사가 사용 기한이 끝나기 2개월 전까지 남은 연차의 사용 날짜를 정해 서면으로 알려야 해요.' },
    m: { name: '근로기준법 제61조 제2항 제2호', url: 'https://www.law.go.kr/법령/근로기준법/제61조',
         text: '입사 첫해 연차도 같아요. 직원이 1차 서면을 받고 10일 안에 알려 주지 않으면, 회사가 입사 1년이 끝나기 1개월 전까지(1차 서면 뒤에 생긴 연차는 10일 전까지) 사용 날짜를 정해 서면으로 알려야 해요.' }
};
function lvToggleLaw(event, btn, key) {
    event.stopPropagation();
    event.preventDefault();
    const open = btn.getAttribute('aria-expanded') !== 'true';
    closeTermTips();
    if (!open) return;
    const L = LV_LAW[key];
    const pop = termPopEl();
    pop.innerHTML = `<b>${L.name}</b><br>${L.text}<br><a class="lv-law-link" href="${L.url}" target="_blank" rel="noopener noreferrer">법령 원문 보기 ↗</a>`;
    pop.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    const r = btn.getBoundingClientRect();
    const left = Math.min(Math.max(r.left - 10, 12), window.innerWidth - pop.offsetWidth - 12);
    pop.style.left = `${Math.max(left, 12)}px`;
    pop.style.top = `${r.bottom + 6}px`;
}
