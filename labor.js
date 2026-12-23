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
                b.amt = lvAnnual(startIsFs ? k : k - 1);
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
    lvCalc();
}

// 사용촉진 날짜 (근로기준법 제61조) — 한 묶음(같은 날 끝나는 연차)에 대해
// 1년 이상분: 기한 끝나기 6개월 전부터 10일 안에 1차 촉구, 2개월 전까지 2차 지정
// 1년 미만분: 3개월 전부터 10일 안에 1차, 1개월 전까지 2차 / 1차 뒤에 생긴 것은 1개월 전부터 5일 안에 1차, 10일 전까지 2차
function lvPromoHtml(group) {
    // 2026-12-23 문구: 법 용어(촉구·시기 지정, "1차 촉구 뒤에 생긴 2일") 대신 회사가 할 일을 순서대로, 연차가 생긴 실제 날짜로
    const e = group[0].expire;
    const e1 = lvAddDays(e, 1);
    const one = (from, to) => `<li><b>①</b> <b>${lvDate(from)} ~ ${lvMD(to)}</b> 사이에<br><span>"남은 연차가 며칠이니, 언제 쓸지 알려 달라"고 서면으로 알려요.</span></li>`;
    const two = until => `<li><b>②</b> 직원이 10일 안에 답하지 않으면, <b>${lvDate(until)}</b>까지<br><span>회사가 쓸 날짜를 정해서 서면으로 알려요.</span></li>`;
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

    let html = '';
    if (at < hire) {
        html += `<div class="lv-answer"><p class="lv-q">지금 쓸 수 있는 연차</p><p class="lv-a">0일</p><p class="lv-s">기준 날짜가 입사일보다 앞이에요.</p></div>`;
    } else {
        // 1. 지금 몇 개, 언제까지
        const h = lvHeld(list, at);
        let s = '';
        if (at < anniv1) s += `<p class="lv-s">입사 첫해에는 매달 ${hireDay}일에 1일씩 늘어요 (최대 11일).</p>`;
        if (!h.total) {
            const first = list.find(b => b.arise > at);
            if (first) s += `<p class="lv-s">${lvDate(first.arise)}에 첫 연차가 생겨요.</p>`;
        } else if (h.parts.length === 1) {
            s += `<p class="lv-s"><b>${lvDate(h.parts[0].exp)}</b>까지 쓰면 돼요.</p>`;
        } else {
            s += h.parts.map(p => `<p class="lv-s">${lvNum(p.amt)}일은 <b>${lvDate(p.exp)}</b>까지 써야 해요.</p>`).join('');
        }
        html += `<div class="lv-answer"><p class="lv-q">지금 쓸 수 있는 연차</p><p class="lv-a">${lvNum(h.total)}일</p>${s}</div>`;

        // 2. 다음 연차
        const next = list.find(b => b.arise > at);
        if (!next && end) {
            html += `<div class="lv-answer"><p class="lv-q">다음 연차</p><p class="lv-s">마지막 근무일(${lvDate(end)}) 뒤라 더 생기지 않아요.</p></div>`;
        }
        if (next) {
            const amt = next.formula ? `${(Math.round(next.amt * 10) / 10).toFixed(1)}일` : `${lvNum(next.amt)}일`;
            html += `<div class="lv-answer"><p class="lv-q">다음 연차</p><p class="lv-s"><b>${lvDate(next.arise)}</b>에 <b>${amt}</b> 생겨요.` +
                (next.formula ? `<br><span class="lv-small">입사한 해에 일한 날만큼 나눠서 줘요 (${next.formula})</span>` : '') + `</p></div>`;
        }

        // 3. 안 쓰고 남으면
        if (h.total) {
            // 수당이 생기는 날부터 3년 안 (임금채권 소멸시효) — 2026-12-22 사용자 지정 문구
            const lines = h.parts.map(p => {
                const from = lvAddDays(p.exp, 1);
                const to = lvAddDays(lvAddMonths(from, 36), -1);
                return (h.parts.length > 1 ? `${lvNum(p.amt)}일은 ` : '') + `<b>${lvDate(from)}</b>에서 <b>${lvDate(to)}</b> 사이에`;
            });
            html += `<div class="lv-answer"><p class="lv-q">안 쓰고 남으면</p><p class="lv-s">${lines.join(', ')} 연차 수당을 줘야 해요.</p></div>`;
        }
    }

    // 접어 두는 것들
    const held = at >= hire ? lvHeld(list, at) : { parts: [] };
    // 사용촉진: 지금 가진 연차 묶음 (없으면 다음에 생길 묶음)
    let groups = held.parts.map(p => list.filter(b => b.expire === p.exp));
    if (!groups.length) {
        const nx = list.find(b => b.arise > at);
        if (nx) groups = [list.filter(b => b.expire === nx.expire)];
    }
    if (groups.length) {
        html += `<details class="lv-more"><summary>수당을 안 주려면 (연차 사용촉진)</summary>
            <p class="lv-small">직원이 연차를 다 쓸 수 있도록, 회사가 아래 날짜에 서면으로 알려 주세요.<br>이렇게 알렸는데도 쓰지 않은 연차는 수당을 주지 않아도 돼요.</p>
            ${groups.map(lvPromoHtml).join('')}</details>`;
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
    html += `<details class="lv-more"${end ? ' open' : ''}><summary>퇴사하면?</summary>
        <label class="xp-label" for="lvEnd">마지막 근무일</label>
        <input type="date" id="lvEnd" class="xp-input" value="${end ? lvFmt(end) : ''}">
        ${quit}</details>`;

    // 연도별로 모두 보기
    const months = all.filter(b => b.kind === 'month');
    let rows = '';
    if (months.length) rows += `<tr><td>${lvFmt(months[0].arise)}<br>~ ${lvFmt(months[months.length - 1].arise)}</td><td>매달 ${hireDay}일에 1일씩<br><b>최대 ${months.length}일</b></td></tr>`;
    all.filter(b => b.kind === 'year').slice(0, 10).forEach(b => {
        const amt = b.formula ? `${(Math.round(b.amt * 10) / 10).toFixed(1)}일` : `${lvNum(b.amt)}일`;
        rows += `<tr><td>${lvFmt(b.arise)}</td><td><b>${amt}</b>${b.formula ? ` <span class="lv-small">(${b.formula})</span>` : ''}</td></tr>`;
    });
    html += `<details class="lv-more"><summary>연도별로 모두 보기</summary>
        <table class="lv-list-table"><thead><tr><th>생기는 날</th><th>연차</th></tr></thead><tbody>${rows}</tbody></table>
        <p class="lv-small">그 뒤로도 2년마다 1일씩 늘어 최대 25일까지 생겨요.</p></details>`;

    // 설명 (맨 아래 따로)
    const notes = [
        '※ 연차를 하나도 쓰지 않았다고 보고 계산했습니다.',
        '※ 결근이 있는 달의 개수만큼 차감하시면 됩니다.',
        '※ 법에서 출근한 것으로 보는 휴가·휴직(출산전후휴가, 육아휴직, 업무상 재해로 쉰 기간 등)은 결근이 아닙니다.'
    ];
    if (fiscal) notes.push('※ 입사한 해의 연차는 일한 날만큼 나눠서 소수점 첫째 자리까지 보여 줍니다. 어림(올림·반올림 등)은 사업장에서 정하시면 됩니다.');
    notes.push('※ 주 15시간 이상 단시간 근로자는 시간 비례로 계산해야 해서 아직 반영하지 않았습니다.');
    html += `<div class="lv-notes">${notes.map(n => `<p>${n}</p>`).join('')}</div>`;

    // 펼쳐 둔 것은 다시 그려도 펼친 채로
    const openNow = [...box.querySelectorAll('details')].map(d => d.open);
    box.innerHTML = html;
    box.querySelectorAll('details').forEach((d, i) => { if (openNow[i]) d.open = true; });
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
