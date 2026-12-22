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
// - 표의 남은 연차는 하나도 안 썼다고 보고 계산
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
    return list;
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

// ---------- 화면 ----------
function goToLabor() {
    showStep('stepLabor');
    lvShowList();
}

function lvShowList() {
    const st = document.getElementById('stepLabor');
    st.dataset.view = 'list';
    document.getElementById('lvTitle').textContent = '노무 계산';
    document.getElementById('lvSub').textContent = '노무 관련 계산을 모아 두었어요.';
    document.getElementById('lvBackText').textContent = '처음 화면';
    window.scrollTo(0, 0);
}

function lvOpen(key) {
    const st = document.getElementById('stepLabor');
    st.dataset.view = key;
    document.getElementById('lvTitle').textContent = '연차 계산';
    document.getElementById('lvSub').textContent = '입사일을 넣으면 연차가 언제 몇 개 생기고, 언제까지 써야 하는지 날짜로 보여 줘요.';
    document.getElementById('lvBackText').textContent = '노무 계산';
    const sel = document.getElementById('lvFs');
    if (!sel.options.length) {
        for (let m = 1; m <= 12; m++) sel.add(new Option(`${m}월 1일`, String(m)));
        sel.value = '1';
    }
    window.scrollTo(0, 0);
    lvCalc();
}

function lvBack() {
    const st = document.getElementById('stepLabor');
    if (st.dataset.view !== 'list') lvShowList();
    else showStep('step2');
}

function lvReset() {
    ['lvHire', 'lvEnd', 'lvAt'].forEach(id => { document.getElementById(id).value = ''; });
    document.getElementById('lvFs').value = '1';
    lvBasis = 'hire';
    lvYears = LV_YEARS_DEFAULT;
    lvCalc();
}

function lvSetBasis(b) { lvBasis = b; lvCalc(); }
function lvMore() { lvYears = Math.min(lvYears + 5, 40); lvCalc(); }

// 사용촉진 날짜 (근로기준법 제61조)
// 1년 이상분: 기한 끝나기 6개월 전부터 10일 안에 1차 촉구, 2개월 전까지 2차 지정
// 1년 미만분: 3개월 전부터 10일 안에 1차 촉구, 1개월 전까지 2차 지정
//            1차 촉구 뒤에 생긴 연차는 1개월 전부터 5일 안에 1차, 기한 10일 전까지 2차
function lvPromoRows(list, end) {
    const rows = [];
    const months = list.filter(b => b.kind === 'month');
    if (months.length) {
        const e = months[0].expire;
        const e1 = lvAddDays(e, 1);
        const s1 = lvSubMonths(e1, 3);
        const later = months.filter(b => b.arise > s1);
        const first = months.length - later.length;
        if (!end || s1 <= end) {
            rows.push({
                what: `1년 미만분 ${first}일`, until: e,
                one: `${lvFmtW(s1)} ~ ${lvFmtW(lvAddDays(s1, 9))}`,
                two: `${lvFmtW(lvAddDays(lvSubMonths(e1, 1), -1))}까지`
            });
        }
        const s2 = lvSubMonths(e1, 1);
        if (later.length && (!end || s2 <= end)) {
            rows.push({
                what: `1년 미만분 중 1차 촉구 뒤에 생긴 ${later.length}일`, until: e,
                one: `${lvFmtW(s2)} ~ ${lvFmtW(lvAddDays(s2, 4))}`,
                two: `${lvFmtW(lvAddDays(e, -10))}까지`
            });
        }
    }
    list.filter(b => b.kind === 'year').forEach(b => {
        const e1 = lvAddDays(b.expire, 1);
        const s = lvSubMonths(e1, 6);
        if (end && s > end) return;
        rows.push({
            what: `${b.label} ${lvNum(b.amt)}일`, until: b.expire,
            one: `${lvFmtW(s)} ~ ${lvFmtW(lvAddDays(s, 9))}`,
            two: `${lvFmtW(lvAddDays(lvSubMonths(e1, 2), -1))}까지`
        });
    });
    return rows;
}

function lvCalc() {
    const box = document.getElementById('lvResult');
    const empty = document.getElementById('lvEmpty');
    const hire = lvParse(document.getElementById('lvHire').value);
    const endRaw = lvParse(document.getElementById('lvEnd').value);
    const at = lvParse(document.getElementById('lvAt').value);
    const fsMonth = Number(document.getElementById('lvFs').value) || 1;
    if (!hire) { box.hidden = true; empty.hidden = false; return; }
    const end = endRaw && endRaw >= hire ? endRaw : null;

    // 보여 줄 마지막 날: 퇴사일이 있으면 퇴사일, 없으면 입사 후 lvYears년
    const showUntil = end || lvAddMonths(hire, 12 * lvYears);
    const buildUntil = Math.max(showUntil, at || 0, end || 0);
    const cut = l => (end ? l.filter(b => b.arise <= end) : l);
    const list = cut(lvBuckets(hire, lvBasis, fsMonth, buildUntil));
    const other = cut(lvBuckets(hire, lvBasis === 'hire' ? 'fiscal' : 'hire', fsMonth, buildUntil));

    let html = `<nav class="calc-switch lv-switch" aria-label="계산 기준">
        <button type="button" class="calc-switch-btn${lvBasis === 'hire' ? ' current' : ''}" onclick="lvSetBasis('hire')">입사일 기준</button>
        <button type="button" class="calc-switch-btn${lvBasis === 'fiscal' ? ' current' : ''}" onclick="lvSetBasis('fiscal')">회계연도 기준</button>
    </nav>`;

    // 조회 날짜
    if (at) {
        let body;
        if (at < hire) body = '<span>입사일 전 날짜예요.</span>';
        else if (end && at > end) body = '<span>마지막 근무일 뒤 날짜예요.</span>';
        else {
            const h = lvHeld(list, at);
            body = `<b class="lv-at-num">${lvNum(h.total)}일</b>` +
                (h.parts.length ? `<span>${h.parts.map(p => `${lvNum(p.amt)}일은 ${lvFmt(p.exp)}까지`).join(' · ')}</span>` : '');
        }
        html += `<div class="lv-at"><p class="lv-at-head">${lvFmtW(at)} 기준 남은 연차</p>${body}</div>`;
    }

    // 날짜별 표
    const events = new Map();   // 날짜 → { add: [], exp: [] }
    const ev = t => { if (!events.has(t)) events.set(t, { add: [], exp: [] }); return events.get(t); };
    ev(hire).hire = true;
    list.forEach(b => { if (b.arise <= showUntil) ev(b.arise).add.push(b); });
    const expGroups = new Map();
    list.forEach(b => {
        const t = lvAddDays(b.expire, 1);
        if (t > showUntil || (end && t > end)) return;
        const key = t + '|' + b.label;
        if (!expGroups.has(key)) expGroups.set(key, { t, label: b.label, amt: 0, expire: b.expire });
        expGroups.get(key).amt += b.amt;
    });
    expGroups.forEach(g => ev(g.t).exp.push(g));
    if (end) ev(end).end = true;

    let rows = '';
    [...events.keys()].sort((a, b) => a - b).forEach(t => {
        const e = events.get(t);
        const lines = [];
        if (e.hire) lines.push('입사');
        e.exp.forEach(g => lines.push(`<span class="lv-exp">${g.label} ${lvNum(g.amt)}일 사용 기한 끝 (${lvFmt(g.expire)}까지) → 안 쓴 만큼 연차수당 생김</span>`));
        e.add.forEach(b => {
            if (b.kind === 'month') lines.push(`1년 미만분 <b>+1일</b> (${b.n}번째)`);
            else lines.push(`${b.label} <b>+${b.formula ? (Math.round(b.amt * 10) / 10).toFixed(1) : lvNum(b.amt)}일</b>${b.formula ? ` <small>(${b.formula})</small>` : ''} <small>${lvFmt(b.expire)}까지 사용</small>`);
        });
        if (e.end) lines.push('<span class="lv-end">마지막 근무일 → 남은 연차는 퇴사 때 수당으로 정산</span>');
        rows += `<tr class="${e.exp.length ? 'lv-row-exp' : ''}${e.end ? ' lv-row-end' : ''}"><td class="lv-date">${lvFmtW(t)}</td><td>${lines.join('<br>')}</td><td class="lv-held">${lvHeldHtml(lvHeld(list, t))}</td></tr>`;
    });
    html += `<h3 class="lv-h">날짜별 발생 · 소멸</h3>
        <div class="lv-table-wrap"><table class="lv-table">
        <thead><tr><th>날짜</th><th>내용</th><th>남은 연차</th></tr></thead>
        <tbody>${rows}</tbody></table></div>`;
    if (!end && lvYears < 40) html += `<button type="button" class="rp-reset lv-more" onclick="lvMore()">5년 더 보기</button>`;

    // 퇴사 정산
    if (end) {
        const sumOf = l => l.reduce((s, b) => s + b.amt, 0);
        const hireSum = sumOf(lvBasis === 'hire' ? list : other);
        const fisSum = sumOf(lvBasis === 'fiscal' ? list : other);
        const left = lvHeld(list, end).total;
        let cmp = '';
        if (fisSum < hireSum - 1e-9) cmp = `<p class="lv-warn">회계연도 기준이 입사일 기준보다 ${lvNum(hireSum - fisSum)}일 적어요. 모자란 만큼 퇴사 때 수당으로 정산해야 합니다.</p>`;
        html += `<h3 class="lv-h">퇴사 정산</h3>
            <div class="lv-settle">
                <p>마지막 근무일 ${lvFmtW(end)}까지 생긴 연차 (모두 더한 것)</p>
                <p>입사일 기준 <b>${lvNum(hireSum)}일</b> · 회계연도 기준 <b>${lvNum(fisSum)}일</b></p>
                <p>퇴사 때 남은 연차 (${lvBasis === 'hire' ? '입사일' : '회계연도'} 기준, 안 썼다면) <b>${lvNum(left)}일</b></p>
                ${cmp}
            </div>`;
    }

    // 사용촉진 일정
    const promo = lvPromoRows(list.filter(b => b.arise <= showUntil), end);
    if (promo.length) {
        html += `<h3 class="lv-h">연차 사용촉진 일정</h3>
            <p class="lv-desc">1차로 남은 연차 일수를 알리고 쓰도록 서면으로 촉구하고, 근로자가 10일 안에 사용 시기를 알려 주지 않으면 2차로 사용 시기를 정해 서면으로 알려 줍니다.</p>
            <div class="lv-table-wrap"><table class="lv-table lv-promo">
            <thead><tr><th>대상 연차</th><th>1차 촉구</th><th>2차 시기 지정</th></tr></thead>
            <tbody>${promo.map(r => `<tr><td>${r.what}<small>${lvFmt(r.until)}까지 사용</small></td><td>${r.one}</td><td>${r.two}</td></tr>`).join('')}</tbody>
            </table></div>`;
    }

    // 설명 (표 아래 따로)
    const notes = [
        '※ 남은 연차는 연차를 하나도 쓰지 않았다고 보고 계산했습니다.',
        '※ 결근이 있는 달의 개수만큼 차감하시면 됩니다.',
        '※ 법에서 출근한 것으로 보는 휴가·휴직(출산전후휴가, 육아휴직, 업무상 재해로 쉰 기간 등)은 결근이 아닙니다.',
        '※ 사용 기한이 끝나면 다음 날 안 쓴 연차만큼 연차수당이 생깁니다. 사용촉진을 제대로 했다면 수당을 주지 않아도 됩니다.'
    ];
    if (lvBasis === 'fiscal') {
        notes.push('※ 회계연도 비례분은 소수점 첫째 자리까지 보여 줍니다. 어림(올림·반올림 등)은 사업장에서 정하시면 됩니다.');
        notes.push('※ 퇴사할 때 회계연도 기준으로 계산한 연차가 입사일 기준보다 적으면, 모자란 만큼 수당으로 정산해야 합니다.');
    }
    if (end) notes.push('※ 연차는 생기는 날에 재직 중이어야 생깁니다. 마지막 근무일이 1주년 전날이면 1주년 15일은 생기지 않습니다.');
    notes.push('※ 주 15시간 이상 단시간 근로자는 시간 비례로 계산해야 해서 아직 반영하지 않았습니다.');
    html += `<div class="lv-notes">${notes.map(n => `<p>${n}</p>`).join('')}</div>`;

    box.innerHTML = html;
    box.hidden = false;
    empty.hidden = true;
}

document.addEventListener('DOMContentLoaded', () => {
    const st = document.getElementById('stepLabor');
    if (!st) return;
    st.addEventListener('input', e => { if (e.target.matches('#lvHire, #lvEnd, #lvAt, #lvFs')) { if (e.target.id !== 'lvAt') lvYears = LV_YEARS_DEFAULT; lvCalc(); } });
    st.addEventListener('change', e => { if (e.target.matches('#lvHire, #lvEnd, #lvAt, #lvFs')) lvCalc(); });
});
