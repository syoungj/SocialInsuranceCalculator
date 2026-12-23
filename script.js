// 보험료율 — 값은 아래 YEAR_DATA에서 고른 연도 것으로 채워짐 (setRateYear)
const RATES = {
    pension: 0,                 // 국민연금 (근로자·사업주 절반씩)
    health: 0,                  // 건강보험 (근로자·사업주 절반씩)
    longterm: 0,                // 장기요양보험 — 건강보험료의 몇 %
    employmentWorker: 0,        // 고용보험 실업급여분 (근로자·사업주 동일, 65세 이상은 제외)
    // 고용안정·직업능력개발사업분: 사업주만 내고, 나이와 무관하게 계속 부과됨 (150인 미만 기업 기준 0.25%)
    // 기업 규모별로 요율이 다르므로(150인 이상은 더 높음), 여기선 가장 흔한 소규모 사업장 기준 값을 씀
    employmentStability: 0.0025,
};

// 고용안정·직업능력개발사업분 — 근로자수별 사업주 요율 (상세 계산에서 고름, 기본 화면은 150인 미만)
// 우선지원대상기업: 제조업 500명 이하 / 건설업·운수 및 창고업 300명 이하 / 도소매업·숙박 및 음식점업 등 200명 이하 / 그 밖의 업종 100명 이하
const EMPLOYMENT_STABILITY_RATES = [
    { label: '150인 미만 기업', rate: 0.0025 },
    { label: '150인 이상 (우선지원 대상기업)', rate: 0.0045 },
    { label: '150인 이상 1,000인 미만 기업', rate: 0.0065 },
    { label: '1,000인 이상 기업, 국가·지방자치단체', rate: 0.0085 },
];

// 국민연금 기준소득월액 상·하한 (매년 7월에 바뀜 — YEAR_DATA에서 채워짐)
const PENSION_BASE_LIMITS = { min: 0, max: 0 };
// 건강보험 직장가입자 월 보험료 상·하한 (근로자·사업주 합친 전체 금액, 각자 절반씩 — YEAR_DATA에서 채워짐)
const HEALTH_PREMIUM_LIMITS = { min: 0, max: 0 };

// 국민연금 기준소득월액: 천원 미만 절사 후 상·하한 안으로
function pensionBaseOf(salary) {
    const base = Math.floor(salary / 1000) * 1000;
    return Math.min(Math.max(base, PENSION_BASE_LIMITS.min), PENSION_BASE_LIMITS.max);
}

// 건강보험료 (half=true면 근로자·사업주 한쪽 몫) — 상·하한 적용
function healthPremiumOf(salary, half) {
    const div = half ? 2 : 1;
    const raw = floor10(salary * RATES.health / div);
    return Math.min(Math.max(raw, HEALTH_PREMIUM_LIMITS.min / div), HEALTH_PREMIUM_LIMITS.max / div);
}

// 상·하한이 적용된 경우에만 안내 문구 (없으면 빈 배열)
function premiumLimitNotes(salary) {
    const notes = [];
    const base = Math.floor(salary / 1000) * 1000;
    if (base > PENSION_BASE_LIMITS.max) notes.push(`국민연금은 기준소득월액 상한(${formatNumber(PENSION_BASE_LIMITS.max)}원)으로 계산했어요.`);
    if (base < PENSION_BASE_LIMITS.min) notes.push(`국민연금은 기준소득월액 하한(${formatNumber(PENSION_BASE_LIMITS.min)}원)으로 계산했어요.`);
    // 상·하한은 7월에 바뀌어서 그 해 1~6월은 값이 다름 — 반기를 나누는 대신, 해당하는 사람에게만 한 줄 안내
    const firstHalf = YEAR_DATA[rateYear].pensionLimitsFirstHalf;
    if (firstHalf && base > firstHalf.max) notes.push(`국민연금 기준소득월액 상한은 ${rateYear}년 1~6월에는 ${formatNumber(firstHalf.max)}원이에요.`);
    if (firstHalf && base < PENSION_BASE_LIMITS.min) notes.push(`국민연금 기준소득월액 하한은 ${rateYear}년 1~6월에는 ${formatNumber(firstHalf.min)}원이에요.`);
    // 7월 이후 상·하한이 아직 발표 전인 해(2027): 지금 값이 그 해 6월까지라는 것만 해당자에게 안내
    if (YEAR_DATA[rateYear].pending.pensionLimits) {
        if (base > PENSION_BASE_LIMITS.max) notes.push(`국민연금 상한은 ${rateYear}년 6월까지의 값이에요. 7월 이후 상한은 아직 발표 전이에요.`);
        if (base < PENSION_BASE_LIMITS.min) notes.push(`국민연금 하한은 ${rateYear}년 6월까지의 값이에요. 7월 이후 하한은 아직 발표 전이에요.`);
    }
    const healthRaw = floor10(salary * RATES.health);
    if (healthRaw > HEALTH_PREMIUM_LIMITS.max) notes.push('건강보험은 보험료 상한액으로 계산했어요.');
    if (healthRaw < HEALTH_PREMIUM_LIMITS.min) notes.push('건강보험은 보험료 하한액으로 계산했어요.');
    return notes;
}

// PDF용 — 화면 문구를 "~했습니다"로
function premiumLimitNotesPdf(salaries) {
    const all = new Set();
    salaries.forEach(v => premiumLimitNotes(v).forEach(t => all.add(t.replace('했어요.', '했습니다.').replace('적용돼요.', '적용됩니다.').replace(/이에요\./g, '입니다.'))));
    return [...all];
}

// 두루누리 사회보험료 지원 상한액 (월평균보수 230만원 × 근로자 요율 × 80% — YEAR_DATA에서 채워짐)
const DURUNURI_CAPS = {
    capBase: 0,         // 지원 한도 계산 기준 월보수 (230만원)
    pension: 0,
    employmentWorker: 0,
};

// ========================================
// 연도별 값 — 화면 머리줄·첫 화면의 연도 칸에서 고른 연도로 모든 계산기가 계산함
// 국민연금 상·하한은 7월에 바뀌므로 그 해 7월부터 쓰는 값을 넣음
// pending: 그 연도 값이 아직 발표되지 않아 앞 연도 값을 그대로 쓴 항목 (화면 아래·PDF 안내에 나옴)
// ========================================
const YEAR_DATA = {
    2025: {
        rates: { pension: 0.09, health: 0.0709, longterm: 0.1295, employmentWorker: 0.009 },
        pensionLimits: { min: 400000, max: 6370000 },     // 2025.7 ~ 2026.6
        pensionLimitsFirstHalf: { min: 390000, max: 6170000 }, // 2025.1 ~ 6 (2024.7 고시값) — 안내 문구용
        healthLimits: { min: 19780, max: 9008340 },       // 고시 2024.12.30 개정판 (신구대비로 확인)
        durunuri: { capBase: 2300000, pension: 82800, employmentWorker: 16560 }, // 2025년 두루누리 안내로 확인
        commutePermille: 0.6,                              // 산재 출퇴근재해 요율 (전 업종 같음)
        pending: {},
    },
    2026: {
        rates: { pension: 0.095, health: 0.0719, longterm: 0.1314, employmentWorker: 0.009 },
        pensionLimits: { min: 410000, max: 6590000 },     // 2026.7 ~ 2027.6
        pensionLimitsFirstHalf: { min: 400000, max: 6370000 }, // 2026.1 ~ 6 (2025.7 고시값) — 안내 문구용
        healthLimits: { min: 20160, max: 9183480 },
        durunuri: { capBase: 2300000, pension: 87400, employmentWorker: 16560 },
        commutePermille: 0.6,
        pending: {},
    },
    2027: {
        // 국민연금 10% (연금개혁, 매년 0.5%p 인상), 건강 7.19% 동결(2026.9.8 건정심),
        // 장기요양 건강보험료의 13.90% (소득 대비 0.9994%, 2026.10.30 장기요양위원회) — 공단 상담으로 확인
        // 고용보험 1.0% 인상안은 아직 논의 중이라 0.9% 유지
        rates: { pension: 0.10, health: 0.0719, longterm: 0.1390, employmentWorker: 0.009 },
        pensionLimits: { min: 410000, max: 6590000 },     // 2027.7 새 값 고시 전까지 2026.7 값
        healthLimits: { min: 20160, max: 9183480 },       // 2027년 고시 전 — 2026년 값
        durunuri: { capBase: 2300000, pension: 87400, employmentWorker: 16560 }, // 2027년 기준 발표 전 — 2026년 값
        commutePermille: 0.6,                              // 2027년 고시 전 — 2026년 값
        pending: {
            employment: '고용보험료율(인상 논의 중)',
            pensionLimits: '국민연금 7월 이후 상·하한',
            healthLimits: '건강보험료 상·하한',
            durunuri: '두루누리 지원율·상한(예산 심의 중)',
            accident: '산재보험료율',
        },
    },
};
const RATE_YEARS = Object.keys(YEAR_DATA).map(Number);
const THIS_YEAR = new Date().getFullYear();
let accidentCommutePermille = 0;  // 산재 출퇴근재해 요율(천분율) — 업종 요율에 더해서 부과됨
// 앱을 열면 항상 올해로 시작 (표에 없는 해면 가장 가까운 해)
let rateYear = Math.min(Math.max(THIS_YEAR, RATE_YEARS[0]), RATE_YEARS[RATE_YEARS.length - 1]);

function setRateYear(year) {
    const d = YEAR_DATA[year];
    if (!d) return;
    rateYear = year;
    Object.assign(RATES, d.rates);
    Object.assign(PENSION_BASE_LIMITS, d.pensionLimits);
    Object.assign(HEALTH_PREMIUM_LIMITS, d.healthLimits);
    Object.assign(DURUNURI_CAPS, d.durunuri);
    accidentCommutePermille = d.commutePermille;
}
setRateYear(rateYear);

// 아직 발표 안 된 값 안내 — 이 계산에 실제로 걸리는 항목만 (없으면 빈 문자열)
// ctx: { salaries, pension, health, employment, durunuri, accident } — 각 보험을 계산했는지(true/false)
//   상·하한은 급여가 지금 상·하한 근처(하한 5% 이내) 또는 바깥일 때만 해당
//   ctx를 안 주면 미발표 항목을 모두 안내
function pendingYearNote(ending = '했어요', ctx) {
    const p = YEAR_DATA[rateYear].pending;
    const salaries = ctx ? (ctx.salaries || []).filter(v => v > 0) : [];
    const pensionNear = v => { const b = Math.floor(v / 1000) * 1000; return b >= PENSION_BASE_LIMITS.min && b < PENSION_BASE_LIMITS.min * 1.05; };  // 바깥이면 premiumLimitNotes가 따로 안내
    const healthNear = v => { const h = floor10(v * RATES.health); return h > HEALTH_PREMIUM_LIMITS.max || h < HEALTH_PREMIUM_LIMITS.min * 1.05; };
    const applies = {
        employment: () => ctx.employment,
        pensionLimits: () => ctx.pension && salaries.some(pensionNear),
        healthLimits: () => ctx.health !== false && salaries.some(healthNear),
        durunuri: () => ctx.durunuri,
        accident: () => ctx.accident,
    };
    const items = Object.keys(p).filter(k => !ctx || (applies[k] ? applies[k]() : true)).map(k => p[k]);
    if (!items.length) return '';
    // 항목 이름이 모두 받침으로 끝나서(…율, …한) "은"
    return `${rateYear}년 ${items.join('·')}은 아직 발표되지 않아 ${rateYear - 1}년 값으로 계산${ending}.`;
}

// 금액 입력칸("1,600,000")을 숫자로 — 쉼표 등 숫자 아닌 글자는 무시
function parseMoney(text) {
    return parseInt(String(text).replace(/[^0-9]/g, ''), 10);
}

// 금액 입력칸에 입력하는 동안 3자리마다 쉼표를 찍음. 쉼표가 생기거나 없어져도
// 커서가 엉뚱한 곳으로 튀지 않도록, 커서 앞 숫자 개수를 기준으로 위치를 되돌림
document.addEventListener('input', e => {
    const el = e.target;
    if (!el.classList || !el.classList.contains('money-input')) return;

    const caret = el.selectionStart ?? el.value.length;
    const digitsBeforeCaret = el.value.slice(0, caret).replace(/[^0-9]/g, '').length;
    const digits = el.value.replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '').slice(0, 12);
    const formatted = digits ? formatNumber(digits) : '';
    if (formatted === el.value) return;

    el.value = formatted;
    let pos = 0;
    for (let seen = 0; pos < formatted.length && seen < digitsBeforeCaret; pos++) {
        if (/\d/.test(formatted[pos])) seen++;
    }
    el.setSelectionRange(pos, pos);
});

// 10원 미만 절사. 0.009 같은 요율은 컴퓨터가 정확히 저장하지 못해 3,000,000×0.009가
// 26,999.999…로 계산되므로, 그냥 내림하면 27,000이 아니라 26,990이 됨 — 아주 작은 값을 더해 보정
function floor10(x) {
    return Math.floor(x / 10 + 1e-9) * 10;
}

// 사업종류별 산재보험료율표 (천분율) — 2024~2026년 같은 값 (2026년도 고시와 28개 업종 대조 완료, 2026.11.20)
// 실제로는 근로복지공단이 사업 내용을 보고 업종을 판단하므로, 이 선택은 참고용 추정치임
const INDUSTRY_RATES = [
    { name: '기타의 각종사업(음식업, 마트 등)', permille: 8 },
    { name: '건설업', permille: 35 },
    { name: '전문·보건·교육·여가관련 서비스업', permille: 6 },
    { name: '도소매·음식·숙박업', permille: 8 },
    { name: '부동산업 및 임대업', permille: 7 },
    { name: '국가 및 지방자치단체의 행정', permille: 9 },
    { name: '금융 및 보험업', permille: 5 },
    { name: '시설관리 및 사업지원 서비스업', permille: 8 },
    { name: '식료품제조업', permille: 16 },
    { name: '섬유 또는 섬유제품 제조업', permille: 11 },
    { name: '목재 및 종이제품 제조업', permille: 20 },
    { name: '출판, 인쇄, 제본 또는 인쇄물가공업', permille: 9 },
    { name: '화학 및 고무제품 제조업', permille: 13 },
    { name: '의약품·화장품·연탄·석유제품 제조업', permille: 7 },
    { name: '기계기구·금속·비금속광물제품제조업', permille: 13 },
    { name: '금속제련업', permille: 10 },
    { name: '전기기계기구·정밀기구·전자제품 제조업', permille: 6 },
    { name: '선박건조 및 수리업', permille: 24 },
    { name: '수제품 및 기타제품 제조업', permille: 12 },
    { name: '철도·항공·창고·운수관련서비스업', permille: 8 },
    { name: '육상 및 수상운수업', permille: 18 },
    { name: '통신업', permille: 9 },
    { name: '전기, 가스, 증기 및 수도사업', permille: 7 },
    { name: '석탄광업 및 채석업', permille: 185 },
    { name: '석회석, 금속, 비금속광업 및 기타광업', permille: 57 },
    { name: '임업', permille: 58 },
    { name: '어업', permille: 27 },
    { name: '농업', permille: 20 },
];

// 실제 산재보험료율 = 업종 요율 + 출퇴근재해 요율 (예: 8 + 0.6 = 8.6‰)
function accidentPermilleOf(industry) {
    return Math.round((industry.permille + accidentCommutePermille) * 10) / 10;
}

// "8.6/1000 (출퇴근 0.6 포함)"
function accidentRateText(industry) {
    return `${accidentPermilleOf(industry)}/1000 (출퇴근 ${accidentCommutePermille} 포함)`;
}

// ========================================
// 외국인 근로자 — 국민연금·고용보험 적용 판단용 자료
// ========================================

// pensionExcluded: 체류자격별 국민연금 당연적용 제외 여부 (2024.4.1. 기준) — 국적보다 먼저 걸러짐
// employment: 체류자격별 고용보험 적용 (2026.10. 기준)
//   full = 당연 적용, reciprocal = 상호주의 충족 시 당연 적용, partial = 고용안정·직능만 당연(실업급여는 신청 시),
//   optional = 근로자 신청 시 전부 적용, excluded = 적용 제외
const VISA_TYPES = [
    { code: 'A-1', name: '외교', pensionExcluded: true, employment: 'excluded' },
    { code: 'A-2', name: '공무', pensionExcluded: true, employment: 'excluded' },
    { code: 'A-3', name: '협정', pensionExcluded: true, employment: 'excluded' },
    { code: 'B-1', name: '사증면제', pensionExcluded: true, employment: 'excluded' },
    { code: 'B-2', name: '관광통과', pensionExcluded: true, employment: 'excluded' },
    { code: 'C-1', name: '일시취재', pensionExcluded: true, employment: 'excluded' },
    { code: 'C-3', name: '단기방문', pensionExcluded: true, employment: 'excluded' },
    { code: 'C-4', name: '단기취업', pensionExcluded: true, employment: 'optional' },
    { code: 'D-1', name: '문화예술', pensionExcluded: true, employment: 'excluded' },
    { code: 'D-2', name: '유학', pensionExcluded: true, employment: 'excluded' },
    { code: 'D-3', name: '기술연수', pensionExcluded: true, employment: 'excluded', ltcOptOut: true },
    { code: 'D-4', name: '일반연수', pensionExcluded: true, employment: 'excluded' },
    { code: 'D-5', name: '취재', pensionExcluded: false, employment: 'excluded' },
    { code: 'D-6', name: '종교', pensionExcluded: true, employment: 'excluded' },
    { code: 'D-7', name: '주재', pensionExcluded: false, employment: 'reciprocal' },
    { code: 'D-8', name: '기업투자', pensionExcluded: false, employment: 'reciprocal' },
    { code: 'D-9', name: '무역경영', pensionExcluded: false, employment: 'reciprocal' },
    { code: 'D-10', name: '구직', pensionExcluded: false, employment: 'excluded' },
    { code: 'E-1', name: '교수', pensionExcluded: false, employment: 'optional' },
    { code: 'E-2', name: '회화', pensionExcluded: false, employment: 'optional' },
    { code: 'E-3', name: '연구', pensionExcluded: false, employment: 'optional' },
    { code: 'E-4', name: '기술지도', pensionExcluded: false, employment: 'optional' },
    { code: 'E-5', name: '전문직업', pensionExcluded: false, employment: 'optional' },
    { code: 'E-6', name: '예술흥행', pensionExcluded: false, employment: 'optional' },
    { code: 'E-7', name: '특정활동', pensionExcluded: false, employment: 'optional' },
    { code: 'E-8', name: '계절근로', pensionExcluded: false, employment: 'optional', ltcOptOut: true },
    { code: 'E-9', name: '비전문취업', pensionExcluded: false, employment: 'partial', ltcOptOut: true },
    { code: 'E-10', name: '선원취업', pensionExcluded: false, employment: 'optional' },
    { code: 'F-1', name: '방문동거', pensionExcluded: true, employment: 'excluded' },
    { code: 'F-2', name: '거주', pensionExcluded: false, employment: 'full' },
    { code: 'F-3', name: '동반', pensionExcluded: true, employment: 'excluded' },
    { code: 'F-4', name: '재외동포', pensionExcluded: false, employment: 'optional' },
    { code: 'F-5', name: '영주', pensionExcluded: false, employment: 'full' },
    { code: 'F-6', name: '결혼이민', pensionExcluded: false, employment: 'full' },
    { code: 'G-1', name: '기타', pensionExcluded: true, employment: 'excluded' },
    { code: 'H-1', name: '관광취업', pensionExcluded: false, employment: 'excluded' },
    { code: 'H-2', name: '방문취업', pensionExcluded: false, employment: 'partial', ltcOptOut: true },
];

// 체류자격별 취업 가능 범위 (출입국관리법 시행령 제23조 등, 2026.11 조사) — 판정이 아니라 안내용.
//   free = 업종 제한 없음, limited = 정해진 범위 안에서만,
//   permit = 원칙적으로 취업 불가(허가를 받으면 가능), none = 국내 취업 불가 → 4대보험 판단 안 함
// permitNote: permit일 때 판정 위에 붙는 "어떤 경우의 판정인지" 안내
const WORK_SCOPE_DEFAULT = { kind: 'limited', text: '체류자격에 정해진 활동으로만 일할 수 있어요.' };
// 유학(D-2)·일반연수(D-4) 시간제취업 — 법무부 「체류민원 자격별 안내매뉴얼」(2026.11.16.) 유학(D-2) 시간제취업 활동 허가
const STUDENT_WORK_LIST = [
    '<b>제조업·건설업·선원 업종</b> — 제조업은 한국어능력 4급 이상이면 허용돼요',
    '<b>유흥업소</b> 등 선량한 풍속에 반하는 일 — 단란주점, 유흥주점, 노래연습장 등',
    '<b>택배기사·배달 라이더·대리기사·보험설계사·학습지 교사·방문판매원</b> 등 특수형태근로',
    '<b>파견·도급·알선</b>으로 일하는 것 — 인력파견업체를 통한 고용은 안 돼요',
    '<b>회화지도 등 전문분야(E-1~E-7)</b> 활동 — 영어키즈카페·영어캠프의 안전보조원·놀이보조원은 허용돼요',
    '<b>원거리 근무</b>',
];
const STUDENT_WHERE = '자세한 내용은 <a href="https://www.hikorea.go.kr" target="_blank" rel="noopener noreferrer">하이코리아</a>, 외국인종합안내센터(<a href="tel:1345">☎1345</a>) 또는 학생이 다니는 학교의 유학생 담당 부서(국제처·어학당)에서 확인하세요.';
const STUDENT_WORK = {
    text: '시간제취업 허가를 받아야 일할 수 있고, 허가를 받아도 일할 수 있는 업종이 제한돼요.',
    listTitle: '허가를 받아도 안 되는 일',
    list: STUDENT_WORK_LIST,
    after: '근무처는 동시에 2곳까지, 허가는 최장 1년이고, 고용주를 바꾸면 미리 새로 허가를 받아야 해요. 주중 근무 시간은 과정·한국어 능력에 따라 10~35시간이고, 한국어 기준을 갖추면 주말·방학은 제한이 없어요.',
    where: STUDENT_WHERE,
    permitNote: '시간제취업 허가를 받은 경우, 아래의 보험들이 가입 가능합니다.',
};
const LANG_STUDENT_WORK = {
    text: '어학연수를 시작한 지 6개월이 지나야 시간제취업 허가를 받을 수 있고, 허가를 받아도 일할 수 있는 업종이 제한돼요.',
    listTitle: '허가를 받아도 안 되는 일',
    list: STUDENT_WORK_LIST,
    after: '근무처는 1곳, 허가는 최장 6개월이고, 고용주를 바꾸면 미리 새로 허가를 받아야 해요. 주당 근무 시간도 정해져 있어요.',
    where: STUDENT_WHERE,
    permitNote: '시간제취업 허가를 받은 경우, 아래의 보험들이 가입 가능합니다.',
};
const WORK_SCOPE = {
    'A-1': { kind: 'none' }, 'A-2': { kind: 'none' }, 'A-3': { kind: 'none' },
    'B-1': { kind: 'none' }, 'B-2': { kind: 'none' }, 'C-1': { kind: 'none' }, 'C-3': { kind: 'none' },
    'D-2': { kind: 'permit', ...STUDENT_WORK },
    'D-4': { kind: 'permit', ...LANG_STUDENT_WORK },
    // 구직(D-10) — 법무부 「체류민원 자격별 안내매뉴얼」(2026.11.16.) "시간제 취업활동 허가 특례" (D-10-1만, D-10-2·3 제외)
    'D-10': {
        kind: 'permit',
        text: '원칙적으로 취업할 수 없고, 체류자격외활동허가(시간제취업)를 받아야 아르바이트를 할 수 있어요.',
        listTitle: '허가를 받을 수 있는 사람 (모두 충족)',
        list: [
            '국내 대학 전문학사 이상 졸업 후 <b>3년 미만</b>',
            '<b>TOPIK 4급</b> 또는 사회통합프로그램 4단계 이상',
            '<b>교수(E-1)~특정활동(E-7)으로 체류한 적이 없음</b> — 취업비자에서 D-10으로 바뀐 사람은 허가를 받을 수 없어요',
        ],
        after: '허가를 받으면 유학생 시간제취업과 같은 분야에서 일할 수 있어요(건설업 등은 안 돼요). 제조업은 사회통합프로그램 4단계 이상 이수자만(TOPIK은 인정 안 돼요), 농업은 한국어 요건 없이 가능해요. 주중 25시간(사회통합프로그램 5단계 이상 30시간), 주말·공휴일은 제한이 없어요. 정식 취업 전 연수비를 받는 단기 인턴은 구직 활동에 포함돼요.',
        where: '자세한 내용은 <a href="https://www.hikorea.go.kr" target="_blank" rel="noopener noreferrer">하이코리아</a> 또는 외국인종합안내센터(<a href="tel:1345">☎1345</a>)에서 확인하세요.',
        permitNote: '체류자격외활동허가(시간제취업)를 받은 경우, 아래의 보험들이 가입 가능합니다.',
    },
    'F-1': { kind: 'permit', text: '원칙적으로 취업할 수 없고, 체류자격외활동허가를 받아야 일할 수 있어요.', permitNote: '체류자격외활동허가를 받은 경우, 아래의 보험들이 가입 가능합니다.' },
    'F-3': { kind: 'permit', text: '원칙적으로 취업할 수 없고, 체류자격외활동허가를 받아야 일할 수 있어요.', permitNote: '체류자격외활동허가를 받은 경우, 아래의 보험들이 가입 가능합니다.' },
    // 기타(G-1) — 법무부 「체류민원 자격별 안내매뉴얼」(2026.11.16.) 기타(G-1) 체류자격외 활동
    'G-1': {
        kind: 'permit',
        text: '다른 체류자격에 해당하지 않는 사람(난민 신청자, 인도적 체류자, 산재·질병 치료나 소송 진행 중인 사람 등)에게 주는 자격이에요. 원칙적으로 취업할 수 없고, 체류자격외활동허가를 받아야 단순노무 분야에서 일할 수 있어요.',
        groups: [
            { title: '허가를 받을 수 있는 사람', items: [
                '<b>난민 신청자</b> — 신청 후 6개월이 지났거나, 근로능력이 없는 가족을 부양해야 하는 등 특히 필요하다고 인정된 경우',
                '<b>인도적 체류허가자</b>와 그 가족 — 난민 신청자와 같은 범위에서 일할 수 있고, 건설업도 가능해요(건설업 기초안전보건교육 이수 필요)',
                '<b>성폭력 피해자, 인지청구 소송 중인 사람</b> 등 인도적 사정이 인정된 일부',
            ] },
            { title: '허가를 받아도 안 되는 일', items: [
                '<b>건설업</b> (난민 신청자)',
                '<b>사행행위 영업</b>, 단란주점·유흥주점의 <b>유흥접객</b>, 선량한 풍속에 반하는 영업',
                '<b>개인과외</b> 교습',
            ] },
        ],
        after: '근무처가 바뀌면 미리 다시 허가를 받아야 해요.',
        permitNote: '체류자격외활동허가를 받은 경우, 아래의 보험들이 가입 가능합니다.',
    },
    'D-1': { kind: 'permit', text: '체류자격에 정해진 활동만 할 수 있고, 다른 일을 하려면 체류자격외활동허가가 필요해요.', permitNote: '체류자격에 정해진 활동이거나 체류자격외활동허가를 받은 경우, 아래의 보험들이 가입 가능합니다.' },
    'D-3': { kind: 'permit', text: '체류자격에 정해진 활동만 할 수 있고, 다른 일을 하려면 체류자격외활동허가가 필요해요.', permitNote: '체류자격에 정해진 활동이거나 체류자격외활동허가를 받은 경우, 아래의 보험들이 가입 가능합니다.' },
    'D-5': { kind: 'permit', text: '체류자격에 정해진 활동만 할 수 있고, 다른 일을 하려면 체류자격외활동허가가 필요해요.', permitNote: '체류자격에 정해진 활동이거나 체류자격외활동허가를 받은 경우, 아래의 보험들이 가입 가능합니다.' },
    'D-6': { kind: 'permit', text: '체류자격에 정해진 활동만 할 수 있고, 다른 일을 하려면 체류자격외활동허가가 필요해요.', permitNote: '체류자격에 정해진 활동이거나 체류자격외활동허가를 받은 경우, 아래의 보험들이 가입 가능합니다.' },
    'D-7': { kind: 'limited', text: '파견된 국내 지사(주재 회사)의 업무만 할 수 있어요.' },
    'D-8': { kind: 'limited', text: '해당 투자기업의 업무만 할 수 있어요.' },
    'D-9': { kind: 'limited', text: '해당 회사(무역·경영)의 업무만 할 수 있어요.' },
    'E-2': { kind: 'limited', text: '외국어 회화 지도로만 일할 수 있어요.' },
    'E-7': { kind: 'limited', text: '허가받은 직종으로만 일할 수 있어요.' },
    'E-8': { kind: 'limited', text: '농업·어업 계절근로로만 일할 수 있어요.' },
    'E-9': { kind: 'limited', text: '고용허가를 받은 사업장에서, 허용 업종(제조·건설·농축산·어업·일부 서비스업)으로만 일할 수 있어요.' },
    'E-10': { kind: 'limited', text: '선원으로만 일할 수 있어요.' },
    'F-2': { kind: 'limited', text: '대부분 제한 없이 일할 수 있지만, 세부 자격에 따라 종전 분야로만 일할 수 있는 경우가 있어요.' },
    'F-4': { kind: 'limited', text: '대부분 일할 수 있지만, 단순노무 일부 직종은 제한돼요(인구감소지역 예외 있음).' },
    'F-5': { kind: 'free', text: '업종 제한 없이 일할 수 있어요.' },
    'F-6': { kind: 'free', text: '업종 제한 없이 일할 수 있어요.' },
    'H-1': { kind: 'limited', text: '일할 수 있지만 업종 제한이 있어요.' },
    'H-2': { kind: 'limited', text: '허용 업종에서만 일할 수 있어요. 2026.2.12부터 새로 발급하지 않고 재외동포(F-4)로 통합됐어요(이미 받은 사람은 체류기간까지 유효).' },
};
function workScopeOf(visa) {
    return WORK_SCOPE[visa.code] || WORK_SCOPE_DEFAULT;
}
// permit 자격이면 "시간제취업 허가를 받은 경우" 같은 전제 문구, 아니면 '' (permitNote 앞부분을 그대로 씀)
function workPermitCase(visa) {
    const scope = workScopeOf(visa);
    return scope.kind === 'permit' && scope.permitNote ? scope.permitNote.split(', 아래')[0] : '';
}
// 한 달 보험료 예상 PDF — 허가가 있어야 일할 수 있는 체류자격이 명단에 있을 때만 안내 한 줄
function permitVisaNotePdf(workers) {
    const byCase = {};
    workers.forEach(w => {
        const c = w.foreign ? workPermitCase(w.foreign.visa) : '';
        if (!c) return;
        byCase[c] = byCase[c] || [];
        if (!byCase[c].includes(w.foreign.visa.code)) byCase[c].push(w.foreign.visa.code);
    });
    const parts = Object.keys(byCase).map(c => `체류자격 ${byCase[c].join('·')} 근로자는 ${c}로 계산했습니다.`);
    return parts.length ? parts.join(' ') + ' 허가 여부는 하이코리아 또는 외국인종합안내센터(☎1345)에서 확인할 수 있습니다.' : '';
}

// 국가별 국민연금 적용 여부 (2026.3.19. 기준, 136개국).
// 이 계산기는 "고용된 근로자(사업장가입자)"만 다루므로, 사업장 기준으로 판단이 갈리는 세 그룹 중
// "사업장·지역 적용제외국"(20개국)만 실제로 국민연금이 제외되고, 나머지(사업장은 당연적용인 116개국 +
// 표에 없는 국가)는 전부 가입 대상 — exempt: true인 나라만 제외 대상.
const PENSION_COUNTRIES = [
    { name: '가나', exempt: false }, { name: '가봉', exempt: false }, { name: '가이아나', exempt: false },
    { name: '그레나다', exempt: false }, { name: '그리스', exempt: false }, { name: '나이지리아', exempt: true },
    { name: '남아프리카공화국', exempt: true },
    { name: '네덜란드', exempt: false }, { name: '네팔', exempt: true }, { name: '노르웨이', exempt: false },
    { name: '뉴질랜드', exempt: false }, { name: '도미니카(연방)', exempt: false }, { name: '독일', exempt: false },
    { name: '덴마크', exempt: false }, { name: '동티모르(티모르민주공화국)', exempt: true }, { name: '라오스', exempt: false },
    { name: '라트비아', exempt: false }, { name: '러시아', exempt: false }, { name: '레바논', exempt: false },
    { name: '루마니아', exempt: false }, { name: '룩셈부르크', exempt: false }, { name: '리비아', exempt: false },
    { name: '리투아니아', exempt: false }, { name: '리히텐슈타인', exempt: false }, { name: '말레이시아', exempt: false },
    { name: '멕시코', exempt: false }, { name: '모나코', exempt: false }, { name: '모로코', exempt: false },
    { name: '모리셔스', exempt: false }, { name: '몬테네그로', exempt: false }, { name: '몰도바', exempt: false },
    { name: '몰디브', exempt: true }, { name: '몰타', exempt: false }, { name: '몽골', exempt: false },
    { name: '미국', exempt: false }, { name: '미얀마', exempt: true }, { name: '바누아투', exempt: false },
    { name: '바베이도스', exempt: false }, { name: '바하마', exempt: false }, { name: '방글라데시', exempt: true },
    { name: '버뮤다', exempt: false }, { name: '베네수엘라', exempt: false }, { name: '베트남', exempt: false },
    { name: '벨기에', exempt: false }, { name: '벨라루스', exempt: true }, { name: '벨리즈', exempt: false },
    { name: '볼리비아', exempt: false }, { name: '부룬디', exempt: false }, { name: '부탄', exempt: false },
    { name: '북마케도니아', exempt: false }, { name: '불가리아', exempt: false }, { name: '브라질', exempt: false },
    { name: '브루나이', exempt: true }, { name: '사우디아라비아', exempt: true }, { name: '세르비아', exempt: false },
    { name: '세인트빈센트그레나딘', exempt: false }, { name: '솔로몬군도', exempt: false }, { name: '수단', exempt: false },
    { name: '수리남', exempt: false }, { name: '스리랑카', exempt: false }, { name: '스와질란드(에스와티니)', exempt: true },
    { name: '스웨덴', exempt: false }, { name: '스위스', exempt: false }, { name: '스페인', exempt: false },
    { name: '슬로바키아', exempt: false }, { name: '슬로베니아', exempt: false }, { name: '시에라리온', exempt: false },
    { name: '싱가포르', exempt: true }, { name: '아르메니아', exempt: true }, { name: '아르헨티나', exempt: false },
    { name: '아제르바이잔', exempt: false },
    { name: '아이슬란드', exempt: false }, { name: '아이티', exempt: false }, { name: '아일랜드', exempt: false },
    { name: '알바니아', exempt: false }, { name: '알제리', exempt: false }, { name: '에콰도르', exempt: false },
    { name: '에스토니아', exempt: false }, { name: '에티오피아', exempt: true }, { name: '엘살바도르', exempt: false },
    { name: '영국', exempt: false }, { name: '예멘', exempt: false }, { name: '오스트리아', exempt: false },
    { name: '오스트레일리아(호주)', exempt: false }, { name: '요르단', exempt: false }, { name: '우간다', exempt: false },
    { name: '우루과이', exempt: false }, { name: '우즈베키스탄', exempt: false }, { name: '우크라이나', exempt: false },
    { name: '이란', exempt: true }, { name: '이스라엘', exempt: false }, { name: '이집트', exempt: false },
    { name: '이탈리아', exempt: false }, { name: '인도', exempt: false }, { name: '인도네시아', exempt: false },
    { name: '일본', exempt: false }, { name: '자메이카', exempt: false }, { name: '조지아', exempt: true },
    { name: '중국', exempt: false }, { name: '짐바브웨', exempt: false }, { name: '체코', exempt: false },
    { name: '칠레', exempt: false }, { name: '카메룬', exempt: false }, { name: '카보베르데', exempt: false },
    { name: '카자흐스탄', exempt: true },
    { name: '캄보디아', exempt: false }, { name: '캐나다', exempt: false }, { name: '케냐', exempt: false },
    { name: '코스타리카', exempt: false }, { name: '코트디부아르', exempt: false }, { name: '콜롬비아', exempt: false },
    { name: '콩고', exempt: false }, { name: '크로아티아', exempt: false }, { name: '키르기스스탄', exempt: false },
    { name: '키프로스', exempt: false }, { name: '타이(태국)', exempt: false }, { name: '타이완(대만)', exempt: false },
    { name: '탄자니아', exempt: false }, { name: '토고', exempt: false }, { name: '통가', exempt: true },
    { name: '튀니지', exempt: false }, { name: '튀르키예(터키)', exempt: false }, { name: '트리니다드토바고', exempt: false },
    { name: '파나마', exempt: false }, { name: '파라과이', exempt: false }, { name: '파키스탄', exempt: true },
    { name: '팔라우', exempt: false }, { name: '페루', exempt: false }, { name: '포르투갈', exempt: false },
    { name: '폴란드', exempt: false }, { name: '프랑스', exempt: false }, { name: '피지', exempt: true },
    { name: '핀란드', exempt: false }, { name: '필리핀', exempt: false }, { name: '헝가리', exempt: false },
    { name: '홍콩', exempt: false },
];
// 외국인 판정에서 국적을 안 골랐을 때 (국민연금은 체류자격만으로 판정)
const NO_COUNTRY = { name: '국적 미선택', exempt: false, unknown: true };
// 우리나라에 많이 오는 나라 중 국민연금 적용제외국 (안내 문구 예시용 — 위 목록의 exempt와 맞출 것)
const PENSION_EXEMPT_EXAMPLES = '네팔·미얀마·방글라데시·파키스탄·카자흐스탄 등';

// 전역 상태
let salary = 0;
let birthDate = null;
let calc = {};                    // 근로자(단일) 계산 결과 (두루누리 토글 시 재사용)
let durunuriApplied = false;
let empCalc = null;               // 첫 화면 계산 결과 — { salary, industryIdx, share(사업주 몫), workerShare } (없으면 아직 계산 전)
let empDurunuriApplied = false;
let totalBillWorkersCalc = [];    // 전문가용 "한 달 총 부과 금액" — 근로자별 계산 결과 (PDF 저장 시 재사용)
let totalBillOwnerCalc = null;    // 전문가용 "한 달 총 부과 금액" — 사업주 본인 계산 결과
let totalBillIndustryIdx = '';    // 전문가용 "한 달 총 부과 금액" — 마지막으로 계산한 업종
let totalBillStabilityRate = RATES.employmentStability;  // 상세 계산 — 고른 근로자수의 고용안정·직능 요율

function showStep(id) {
    document.querySelectorAll('.step').forEach(step => step.classList.remove('active'));
    document.getElementById(id).classList.add('active');
    // 상단 막대의 오른쪽 버튼(첫 화면은 "상담", 그 외에는 "이전")을 CSS에서 바꿀 수 있게 지금 화면을 표시
    document.body.dataset.step = id;
    if (typeof toggleFab === 'function') toggleFab(false);   // 화면이 바뀌면 떠 있는 연락처 메뉴는 닫음
    window.scrollTo(0, 0);
}

// 첫 화면(기본 계산): 같은 급여로 근로자 몫(worker) / 사업주 몫(employer) 중 어느 결과를 볼지
let mainMode = 'worker';

function setMainMode(mode) {
    mainMode = mode;
    document.getElementById('step2').dataset.mode = mode;
    [['modeWorkerBtn', 'worker'], ['modeEmployerBtn', 'employer']].forEach(([id, m]) => {
        const btn = document.getElementById(id);
        btn.classList.toggle('current', m === mode);
        btn.setAttribute('aria-pressed', m === mode);
    });
    showMainResult();
}

// 계산한 결과가 있으면 지금 고른 쪽 결과만 보임
function showMainResult() {
    const has = !!empCalc;
    document.getElementById('workerResultSection').style.display = has && mainMode === 'worker' ? 'block' : 'none';
    document.getElementById('employerResultSection').style.display = has && mainMode === 'employer' ? 'block' : 'none';
}

// 결과 안 나이 켜기/끄기 — 생년월 대신 눌러서 고름
// 60세 이상: 국민연금 제외 / 65세 이상(65세 이후 입사): 고용보험 실업급여분 제외
// 65세 이후 입사면 60세 이상이기도 해서, 65를 켜면 60도 켜지고 60을 끄면 65도 꺼짐
let ageOver60 = false;
let ageOver65 = false;

function mainAgeFlags() {
    return { manual: true, pension: ageOver60, employment: ageOver65 };
}

function setAgeToggle(age, on) {
    if (age === 60) {
        ageOver60 = on;
        if (!on) ageOver65 = false;
    } else {
        ageOver65 = on;
        if (on) ageOver60 = true;
    }
    syncAgeToggles();
    calculateMain();
}

// 상세 계산·외국인·보험별의 나이 켜기/끄기 — data-age-group 안의 60·65 한 쌍을 서로 맞춤 (첫 화면 setAgeToggle과 같은 규칙)
function syncAgePair(input) {
    const group = input.closest('[data-age-group]');
    const c60 = group.querySelector('input[data-age="60"]');
    const c65 = group.querySelector('input[data-age="65"]');
    if (input === c65 && c65.checked && c60) c60.checked = true;
    if (input === c60 && !c60.checked && c65) c65.checked = false;
}

function readAgeGroup(group) {
    const c60 = group.querySelector('input[data-age="60"]');
    const c65 = group.querySelector('input[data-age="65"]');
    return { manual: true, pension: !!(c60 && c60.checked), employment: !!(c65 && c65.checked) };
}

function clearAgeGroup(group) {
    group.querySelectorAll('input[data-age]').forEach(c => { c.checked = false; });
}

// 결과 표 줄 안에 넣는 나이 스위치 (외국인·보험별) — handler는 바뀐 값을 받아 다시 계산하는 함수 이름
function ageSwitchHTML(age, on, handler) {
    const note = age === 65 ? '<span class="age-toggle-note">65세 이후 입사는 실업급여 제외</span>' : '';
    return `<label class="age-toggle"><input type="checkbox" data-age="${age}"${on ? ' checked' : ''} onchange="${handler}(this)"><span class="age-sw" aria-hidden="true"></span><span class="age-toggle-name">${age}세 이상</span>${note}</label>`;
}

// 60·65 스위치 값 바꾸기 — 65를 켜면 60도, 60을 끄면 65도 (첫 화면과 같은 규칙)
function applyAgeSwitch(state, input) {
    const on = input.checked;
    if (input.dataset.age === '60') {
        state.pension = on;
        if (!on) state.employment = false;
    } else {
        state.employment = on;
        if (on) state.pension = true;
    }
}

// 결과·자세히에 보일 나이 표시 (해당 없으면 빈 글자)
function ageLabel(a) {
    if (!a) return '';
    if (a.employment) return '65세 이후 입사';
    if (a.pension) return '60세 이상';
    return '';
}

function syncAgeToggles() {
    document.querySelectorAll('#step2 .age-toggle input').forEach(el => {
        el.checked = el.dataset.age === '60' ? ageOver60 : ageOver65;
    });
}

// "199001" 6자리 문자열을 {year, month}로 변환 (형식이 이상하면 null)
function parseBirthdate(raw) {
    if (!/^\d{6}$/.test(raw)) return null;
    const year = parseInt(raw.slice(0, 4), 10);
    const month = parseInt(raw.slice(4, 6), 10);
    const thisYear = new Date().getFullYear();
    if (year < 1900 || year > thisYear) return null;
    if (month < 1 || month > 12) return null;
    return { year, month };
}

// {year, month}에서 개월 수를 더한(뺀) {year, month} 계산 (년 경계 자동 처리)
function addMonths(year, month, delta) {
    const totalMonths = year * 12 + (month - 1) + delta;
    return { year: Math.floor(totalMonths / 12), month: (totalMonths % 12) + 1 };
}

// {year, month} 두 값 비교: a가 b보다 이르면 -1, 같으면 0, 늦으면 1
function compareYearMonth(a, b) {
    if (a.year !== b.year) return a.year < b.year ? -1 : 1;
    if (a.month !== b.month) return a.month < b.month ? -1 : 1;
    return 0;
}

// 만 60세(국민연금)·65세(고용보험 실업급여) 도달로 인한 제외 여부 계산
// (생일이 속한 달의 다음 달부터 제외 시작 — 생일이 속한 달까지는 그대로 부과됨)
// 근로자·사업주·상세 계산 전부 같은 생년월 기준으로 공통 사용 (bd 생략 시 전역 birthDate 사용)
function calculateExemptions(bd = birthDate) {
    // 첫 화면 나이 켜기/끄기 값 ({ manual: true, pension, employment }) — 날짜 계산 없이 그대로
    if (bd && bd.manual) return { pensionExempt: !!bd.pension, employmentExempt: !!bd.employment, pensionExemptNextMonth: false, employmentExemptNextMonth: false };
    // 생년월을 넣지 않으면 만 60세 미만으로 보고 4대보험을 모두 계산
    if (!bd) return { pensionExempt: false, employmentExempt: false, pensionExemptNextMonth: false, employmentExemptNextMonth: false };
    const now = new Date();
    const currentYM = { year: now.getFullYear(), month: now.getMonth() + 1 };
    const nextYM = addMonths(currentYM.year, currentYM.month, 1);

    const pensionExemptStart = addMonths(bd.year + 60, bd.month, 1);
    const employmentExemptStart = addMonths(bd.year + 65, bd.month, 1);

    const pensionExempt = compareYearMonth(currentYM, pensionExemptStart) >= 0;
    const employmentExempt = compareYearMonth(currentYM, employmentExemptStart) >= 0;

    // 아직은 부과되지만 다음 달부터 제외되는 경우 미리 안내
    const pensionExemptNextMonth = !pensionExempt && compareYearMonth(nextYM, pensionExemptStart) >= 0;
    const employmentExemptNextMonth = !employmentExempt && compareYearMonth(nextYM, employmentExemptStart) >= 0;

    return { pensionExempt, employmentExempt, pensionExemptNextMonth, employmentExemptNextMonth };
}

// 근로자 본인 부담금 계산 (급여·생년월을 받아 계산) — 근로자(기본) 계산·상세 계산·외국인 계산이 공용으로 사용
// (60세 되는 달의 다음 달부터 국민연금 제외, 65세 되는 달의 다음 달부터 고용보험 실업급여 제외)
function computeWorkerShare(workerSalary, workerBirthDate) {
    const { pensionExempt, employmentExempt, pensionExemptNextMonth, employmentExemptNextMonth } = calculateExemptions(workerBirthDate);

    // 국민연금: 보수월액을 천원 단위로 절사 후 계산, 최종 금액도 일의 단위(10원 미만) 절사
    const pensionBase = pensionBaseOf(workerSalary);
    const pension = pensionExempt ? 0 : floor10(pensionBase * RATES.pension / 2);

    // 건강보험 · 장기요양보험: 둘 다 일의 단위(10원 미만) 절사
    const health = healthPremiumOf(workerSalary, true);
    const longterm = floor10(health * RATES.longterm);
    const employment = employmentExempt ? 0 : floor10(workerSalary * RATES.employmentWorker);
    const total = pension + health + longterm + employment;
    const netPay = workerSalary - total;

    return {
        pension, health, longterm, employment, total, netPay,
        pensionExempt, employmentExempt, pensionExemptNextMonth, employmentExemptNextMonth
    };
}

// 생년월 입력칸 읽기 — 비어 있으면 { bd: null } (만 60세 미만으로 계산), 형식이 틀리면 { error: true }
function readOptionalBirth(inputId) {
    const raw = document.getElementById(inputId).value.trim();
    if (!raw) return { bd: null };
    const bd = parseBirthdate(raw);
    return bd ? { bd } : { error: true };
}

// 첫 화면 계산 — 급여 하나로 근로자 몫·사업주 몫을 함께 계산해 두고, 전환 단추로 골라 봄
// (나이는 결과 안 켜기/끄기, 산재는 결과 안 업종 고르기)
function calculateMain(fromButton) {
    const salaryVal = parseMoney(document.getElementById('mainSalary').value);
    const errorEl = document.getElementById('mainInputError');

    if (!salaryVal || salaryVal <= 0) {
        errorEl.style.display = 'block';
        empCalc = null;
        showMainResult();
        return;
    }
    errorEl.style.display = 'none';

    const age = mainAgeFlags();
    salary = salaryVal;
    calc = computeWorkerShare(salary, age);
    durunuriApplied = false;

    const industryIdx = document.getElementById('employerIndustryType').value;
    empCalc = {
        salary,
        industryIdx,
        share: computeEmployerShare(salary, age, industryIdx),
        workerShare: computeWorkerShare(salary, age),  // 근로자 부담분 — 화면엔 총액 한 줄, 상세는 PDF
    };
    empDurunuriApplied = false;

    renderResult();
    renderEmployerResult();
    showMainResult();

    // 폰: 계산하기를 누르면 전환 단추가 맨 위에 오게 내려 줌 (결과가 바로 보이게)
    if (fromButton && window.innerWidth < 900) {
        const top = document.getElementById('mainSwitch').getBoundingClientRect().top + window.scrollY - 16;
        window.scrollTo({ top, behavior: 'smooth' });
    }
}

// 계산 결과를 화면에 반영
function renderResult() {
    document.getElementById('displaySalary').textContent = formatNumber(salary) + '원';
    document.getElementById('resultPension').textContent = formatNumber(calc.pension) + '원';
    document.getElementById('resultHealth').textContent = formatNumber(calc.health) + '원';
    document.getElementById('resultLongterm').textContent = formatNumber(calc.longterm) + '원';
    document.getElementById('resultEmployment').textContent = formatNumber(calc.employment) + '원';
    document.getElementById('resultTotal').textContent = formatNumber(calc.total) + '원';
    document.getElementById('resultNetPay').textContent = formatNumber(calc.netPay) + '원';
    ['resultPension', 'resultEmployment', 'resultTotal', 'resultNetPay'].forEach(id => {
        document.getElementById(id).classList.remove('value-changed');
    });

    // 항목 옆 요율 표시 (면제된 항목은 요율 대신 "면제"로 표시)
    document.getElementById('resultPensionRate').textContent = calc.pensionExempt ? '(면제)' : formatRate(RATES.pension / 2 * 100);
    document.getElementById('resultHealthRate').textContent = formatRate(RATES.health / 2 * 100);
    document.getElementById('resultLongtermRate').textContent = `(건강보험료 × ${roundRate(RATES.longterm * 100)}%)`;
    document.getElementById('resultEmploymentRate').textContent = calc.employmentExempt ? '(면제)' : formatRate(RATES.employmentWorker * 100);

    // 나이 관련 예외는 실제로 해당될 때만 안내
    const notices = [];
    if (!calc.pensionExempt) notices.push(...premiumLimitNotes(salary));
    else notices.push(...premiumLimitNotes(salary).filter(t => !t.startsWith('국민연금')));
    const ageNotice = document.getElementById('ageNotice');
    if (notices.length > 0) {
        ageNotice.textContent = 'ℹ️ ' + notices.join(' ');
        ageNotice.style.display = 'block';
    } else {
        ageNotice.style.display = 'none';
    }

    // 두루누리 안내: 앱이 대상 여부를 판단하지 않도록 누구에게나 제도 안내는 보여주고,
    // 상자는 제도 기준(월급여 270만원 미만)일 때만 보여줌 — 270만원부터는 아예 숨김(급여를 낮춰 신고하라는 뜻으로 보이지 않게)
    const durunuriBtn = document.getElementById('durunuriToggleBtn');
    durunuriBtn.textContent = '두루누리 적용해 보기';
    durunuriBtn.classList.remove('applied');
    document.getElementById('durunuriBanner').style.display = salary < 2700000 ? 'block' : 'none';
    document.getElementById('durunuriCapNotice').style.display = 'none';
}

// 사업주(기본) 결과를 화면에 반영 — 두루누리 적용 여부(empDurunuriApplied)에 따라 국민연금·고용보험·합계가 바뀜
function renderEmployerResult() {
    const s = empCalc.share;
    const dn = empDurunuriApplied ? computeDurunuriBurden(s) : null;
    const pension = dn ? dn.pension : s.pensionEmployer;
    const employment = dn ? dn.employment : s.employmentEmployer;
    const total = dn ? dn.total : s.total;
    const set = (id, text) => { document.getElementById(id).textContent = text; };

    set('empDisplaySalary', formatNumber(empCalc.salary) + '원');
    set('empResultTotal', formatNumber(total) + '원');
    // 근로자 부담분까지 합친 총액 (두루누리를 적용해 보는 중이면 근로자 몫에도 같이 반영)
    const workerTotal = dn ? computeDurunuriDeduction(empCalc.workerShare, empCalc.salary).total : empCalc.workerShare.total;
    set('empGrandTotal', `· 근로자 몫까지 총 ${formatNumber(total + workerTotal)}원`);
    document.getElementById('empGrandTotal').classList.toggle('value-changed', !!dn);
    set('empPension', formatNumber(pension) + '원');
    set('empHealth', formatNumber(s.healthEmployer) + '원');
    set('empLongterm', formatNumber(s.longtermEmployer) + '원');
    set('empEmployment', formatNumber(employment) + '원');
    set('empAccident', s.accidentEmployer === null ? '업종을 골라요' : formatNumber(s.accidentEmployer) + '원');

    set('empPensionRate', s.pensionExempt ? '(면제)' : formatRate(RATES.pension / 2 * 100));
    set('empHealthRate', formatRate(RATES.health / 2 * 100));
    set('empLongtermRate', `(건강보험료 × ${roundRate(RATES.longterm * 100)}%)`);
    if (s.employmentExempt) {
        document.getElementById('empEmploymentRate').innerHTML = withJikneungTip(`(고용안정·직능 ${roundRate(RATES.employmentStability * 100)}%만)`);
    } else {
        set('empEmploymentRate', formatRate((RATES.employmentWorker + RATES.employmentStability) * 100));
    }
    set('empAccidentRate', s.accidentPermille === null ? '' : `(${s.accidentPermille}/1000, 출퇴근 포함·참고용)`);
    document.getElementById('empAccidentInfo').style.display = s.accidentPermille === null ? 'none' : '';

    ['empPension', 'empEmployment', 'empResultTotal'].forEach(id => {
        document.getElementById(id).classList.toggle('value-changed', !!dn);
    });

    // 나이 관련 예외는 실제로 해당될 때만 안내
    const notices = [];
    notices.push(...premiumLimitNotes(empCalc.salary).filter(t => !(s.pensionExempt && t.startsWith('국민연금'))));
    const ageNotice = document.getElementById('employerAgeNotice');
    ageNotice.textContent = notices.length ? 'ℹ️ ' + notices.join(' ') : '';
    ageNotice.style.display = notices.length ? 'block' : 'none';

    // 두루누리: 앱이 대상 여부를 판단하지 않음 — 270만원 미만일 때만 상자와 "적용해 보기"를 보여줌
    const eligible = empCalc.salary < 2700000;
    const btn = document.getElementById('empDurunuriToggleBtn');
    btn.textContent = empDurunuriApplied ? '원래 금액 보기' : '두루누리 적용해 보기';
    btn.classList.toggle('applied', empDurunuriApplied);
    document.getElementById('empDurunuriBanner').style.display = eligible ? '' : 'none';
    const capText = dn ? durunuriCapNoticeText(dn.pensionCapped, dn.employmentCapped, true) : '';
    const capNotice = document.getElementById('empDurunuriCapNotice');
    capNotice.textContent = capText;
    capNotice.style.display = capText ? '' : 'none';
}

function toggleEmployerDurunuri() {
    if (!empCalc) return;
    empDurunuriApplied = !empDurunuriApplied;
    renderEmployerResult();
}

// 산재보험료율 드롭다운에 업종 목록 채우기 (최초 1회)
function populateIndustryOptions(selectId) {
    const select = document.getElementById(selectId);
    if (!select || select.options.length > 0) return;

    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = '업종을 선택해주세요';
    select.appendChild(placeholder);

    INDUSTRY_RATES.forEach((industry, idx) => {
        const option = document.createElement('option');
        option.value = idx;
        option.textContent = `${industry.name} (${industry.permille}/1000)`;
        select.appendChild(option);
    });
}

// 사업주가 근로자 1명 때문에 부담하는 보험료 계산 (급여·생년월·업종을 받아 계산)
// (근로자 몫은 이 함수에서 계산 안 함 — computeWorkerShare가 따로 담당. 산재보험은 선택한 업종 요율로 추정 계산 — 실제 공단 분류와 다를 수 있음)
function computeEmployerShare(workerSalary, workerBirthDate, industryIdx, stabilityRate = RATES.employmentStability) {
    const { pensionExempt, employmentExempt, pensionExemptNextMonth, employmentExemptNextMonth } = calculateExemptions(workerBirthDate);

    const pensionBase = pensionBaseOf(workerSalary);
    const pensionEmployer = pensionExempt ? 0 : floor10(pensionBase * RATES.pension / 2);

    const healthWorkerHalf = healthPremiumOf(workerSalary, true);
    const healthEmployer = healthWorkerHalf; // 건강보험은 나이 제한 없이 계속 부과됨 (근로자·사업주 절반씩 동일)

    const longtermEmployer = floor10(healthWorkerHalf * RATES.longterm);

    // 고용보험 사업주 몫: 실업급여분(0.9%, 65세 이상 제외)은 근로자와 동일하게 나이 영향을 받고,
    // 고용안정·직업능력개발사업분(0.25%)은 사업주 전용이라 나이와 무관하게 계속 부과됨
    const employmentEmployerRate = employmentExempt
        ? stabilityRate
        : RATES.employmentWorker + stabilityRate;
    // 고지서처럼 실업급여분과 고용안정·직능분을 각각 10원 미만 절사한 뒤 더함 (한 번에 곱하면 10원 차이가 날 수 있음)
    // 두루누리는 실업급여분·고용안정·직업능력개발분 모두 80% 지원 (각각 230만원 기준 한도)
    const employmentUnemploymentEmployer = employmentExempt ? 0 : floor10(workerSalary * RATES.employmentWorker);
    const employmentEmployer = employmentUnemploymentEmployer + floor10(workerSalary * stabilityRate);

    // 산재보험 — 업종을 선택했을 때만 계산 (선택 전에는 총액에서 제외)
    let accidentEmployer = null;
    let accidentPermille = null;
    if (industryIdx !== '' && industryIdx !== null && industryIdx !== undefined) {
        const industry = INDUSTRY_RATES[parseInt(industryIdx, 10)];
        accidentPermille = accidentPermilleOf(industry);
        accidentEmployer = floor10(workerSalary * accidentPermille / 1000);
    }

    const total = pensionEmployer + healthEmployer + longtermEmployer + employmentEmployer + (accidentEmployer || 0);

    return {
        pensionEmployer, healthEmployer, longtermEmployer, employmentEmployer, employmentUnemploymentEmployer, accidentEmployer, total,
        pensionExempt, employmentExempt, pensionExemptNextMonth, employmentExemptNextMonth,
        employmentEmployerRate, stabilityRate, accidentPermille
    };
}

// 두루누리 지원 적용 시 본인 부담액 (80% 지원, 상한액 있으면 상한액만큼만 지원)
function durunuriSupportedAmount(original, cap) {
    const support80 = floor10(original * 0.8);
    if (support80 > cap) {
        return original - cap;
    }
    return floor10(original * 0.2);
}

// 80% 지원금이 상한액을 넘어서, 실제로 상한액만큼만 지원된 경우인지
function durunuriCapApplied(original, cap) {
    return floor10(original * 0.8) > cap;
}

// 상한액이 적용된 항목이 있을 때만 안내 문구를 만들어 반환 (없으면 빈 문자열)
// 사업주 고용안정·직능분 지원 한도 (근로자수 150인 미만 기준 — 두루누리는 10인 미만 사업장만 대상)
function durunuriStabilityCapText() {
    return `${formatNumber(Math.round(DURUNURI_CAPS.capBase * RATES.employmentStability * 0.8))}원`;
}

function durunuriCapNoticeText(pensionCapped, employmentCapped, employer = false) {
    if (!pensionCapped && !employmentCapped) return '';
    const items = [];
    if (pensionCapped) items.push(`국민연금 ${formatNumber(DURUNURI_CAPS.pension)}원`);
    if (employmentCapped) items.push(`고용보험 ${formatNumber(DURUNURI_CAPS.employmentWorker)}원`
        + (employer ? `, 고용안정·직능 ${durunuriStabilityCapText()}` : ''));
    return `※ 월급여가 높아 지원금이 상한액(${items.join(', ')})까지만 적용됐어요.`;
}

// 두루누리 지원 토글 (근로자 단일 계산)
function toggleDurunuri() {
    durunuriApplied = !durunuriApplied;
    const btn = document.getElementById('durunuriToggleBtn');
    const capNotice = document.getElementById('durunuriCapNotice');

    let pension = calc.pension;
    let employment = calc.employment;
    let pensionCapped = false;
    let employmentCapped = false;

    if (durunuriApplied) {
        if (!calc.pensionExempt) {
            pensionCapped = durunuriCapApplied(calc.pension, DURUNURI_CAPS.pension);
            pension = durunuriSupportedAmount(calc.pension, DURUNURI_CAPS.pension);
        }
        if (!calc.employmentExempt) {
            employmentCapped = durunuriCapApplied(calc.employment, DURUNURI_CAPS.employmentWorker);
            employment = durunuriSupportedAmount(calc.employment, DURUNURI_CAPS.employmentWorker);
        }
        btn.textContent = '원래 금액 보기';
        btn.classList.add('applied');
    } else {
        pension = calc.pension;
        employment = calc.employment;
        btn.textContent = '두루누리 적용해 보기';
        btn.classList.remove('applied');
    }

    const capNoticeText = durunuriCapNoticeText(pensionCapped, employmentCapped);
    capNotice.textContent = capNoticeText;
    capNotice.style.display = capNoticeText ? '' : 'none';

    const total = pension + calc.health + calc.longterm + employment;
    const netPay = salary - total;
    document.getElementById('resultPension').textContent = formatNumber(pension) + '원';
    document.getElementById('resultEmployment').textContent = formatNumber(employment) + '원';
    document.getElementById('resultTotal').textContent = formatNumber(total) + '원';
    document.getElementById('resultNetPay').textContent = formatNumber(netPay) + '원';

    // 두루누리 적용으로 바뀐 금액은 색을 다르게 해서 눈에 띄게 한다
    const changedIds = ['resultPension', 'resultEmployment', 'resultTotal', 'resultNetPay'];
    changedIds.forEach(id => {
        document.getElementById(id).classList.toggle('value-changed', durunuriApplied);
    });
}

// ============================================================
// 전문가용 — "한 달 총 부과 금액" (근로자 공제분 + 사업주 부담분을 전부 합친 실제 고지서 기준 총액)
// 사업주 화면과 별개의 독립 입력란을 씀(재입력 필요) — 기본 화면은 단순 계산 전용으로 유지하려는 설계 원칙
// ============================================================
function addTotalBillWorkerRow() {
    const container = document.getElementById('totalBillWorkerRows');
    const n = container.children.length + 1;
    const row = document.createElement('div');
    // 한 사람 = 한 줄 (PC는 표처럼 7칸, 휴대폰은 4칸 + 외국인 체크 시 아래에 선택칸 상자)
    row.className = 'multi-worker-row tb-row';
    row.innerHTML = `
        <span class="mw-row-num">${n}</span>
        <input type="text" class="mw-salary money-input xp-input" inputmode="numeric" placeholder="월급여" autocomplete="new-password" aria-label="${n}번 월급여">
        <span class="tb-age" data-age-group>
            <label class="age-toggle age-mini"><input type="checkbox" data-age="60" onchange="syncAgePair(this)" aria-label="${n}번 60세 이상"><span class="age-sw" aria-hidden="true"></span><span class="age-toggle-name">60</span></label>
            <label class="age-toggle age-mini"><input type="checkbox" data-age="65" onchange="syncAgePair(this)" aria-label="${n}번 65세 이후 입사"><span class="age-sw" aria-hidden="true"></span><span class="age-toggle-name">65</span></label>
        </span>
        <label class="tb-foreign-toggle"><input type="checkbox" class="tb-foreign-check" onchange="toggleTotalBillForeign(this)" aria-label="${n}번 외국인"></label>
        <span class="tb-foreign-off" aria-hidden="true"><span>—</span><span>—</span><span>—</span></span>
        <div class="tb-foreign-panel" style="display:none;">
            <select class="tb-visa xp-input" onchange="updateTotalBillJoin(this)" aria-label="${n}번 체류자격"></select>
            <select class="tb-country xp-input" aria-label="${n}번 국적"></select>
            <select class="tb-join xp-input" style="display:none;" aria-label="${n}번 실업급여 가입"></select>
            <select class="tb-ltc xp-input" style="display:none;" aria-label="${n}번 장기요양 가입제외"><option value="no">장기요양 가입</option><option value="yes">장기요양 가입제외 신청</option></select>
        </div>
    `;
    fillSelectOptions(row.querySelector('.tb-visa'), '체류자격', VISA_TYPES, v => `${v.code} (${v.name})`);
    // 국내 취업이 안 되는 체류자격(외국인 판정과 같은 WORK_SCOPE 'none')은 고를 수 없게 — 보험료를 계산할 대상이 아님
    row.querySelectorAll('.tb-visa option').forEach(o => {
        if (o.value !== '' && workScopeOf(VISA_TYPES[parseInt(o.value, 10)]).kind === 'none') {
            o.disabled = true;
            o.textContent += ' · 취업 불가';
        }
    });
    fillSelectOptions(row.querySelector('.tb-country'), '국적', PENSION_COUNTRIES, c => c.name);
    container.appendChild(row);
    updateTotalBillCount();
}

// 명단 위 "근로자 명단 N명" 표시
function updateTotalBillCount() {
    document.getElementById('totalBillCount').textContent = `${document.getElementById('totalBillWorkerRows').children.length}명`;
}

function fillSelectOptions(select, placeholder, items, labelOf) {
    select.innerHTML = `<option value="">${placeholder}</option>` +
        items.map((item, idx) => `<option value="${idx}">${labelOf(item)}</option>`).join('');
}

function toggleTotalBillForeign(checkbox) {
    const row = checkbox.closest('.tb-row');
    row.querySelector('.tb-foreign-panel').style.display = checkbox.checked ? 'grid' : 'none';
    row.classList.toggle('is-foreign', checkbox.checked);
}

// 실업급여(또는 고용보험 전체)를 근로자가 신청해야 가입되는 체류자격일 때만 가입 여부 칸을 보여줌
function updateTotalBillJoin(visaSelect) {
    const joinSelect = visaSelect.closest('.tb-foreign-panel').querySelector('.tb-join');
    const visa = visaSelect.value === '' ? null : VISA_TYPES[parseInt(visaSelect.value, 10)];
    const ltcSelect = visaSelect.closest('.tb-foreign-panel').querySelector('.tb-ltc');
    ltcSelect.style.display = visa && visa.ltcOptOut ? 'block' : 'none';
    if (!visa || !visa.ltcOptOut) ltcSelect.value = 'no';
    if (!visa || (visa.employment !== 'partial' && visa.employment !== 'optional')) {
        joinSelect.style.display = 'none';
        joinSelect.innerHTML = '';
        return;
    }
    const what = visa.employment === 'partial' ? '실업급여' : '고용보험';
    joinSelect.innerHTML = `<option value="no">${what} 가입 신청 안 함</option><option value="yes">${what} 가입 신청함</option>`;
    joinSelect.style.display = 'block';
}

// 맨 아래 줄 삭제 (최소 1줄은 남겨둠)
function removeTotalBillWorkerRow() {
    const container = document.getElementById('totalBillWorkerRows');
    if (container.children.length <= 1) return;
    container.removeChild(container.lastElementChild);
    updateTotalBillCount();
}

// 이 항목을 처음 펼쳤을 때 기본 2줄 준비 (이미 입력한 값이 있으면 그대로 유지)
function initTotalBillWorkerRows() {
    const container = document.getElementById('totalBillWorkerRows');
    if (container.children.length > 0) return;
    addTotalBillWorkerRow();
    addTotalBillWorkerRow();
}

// 사업주 본인 넣기/빼기 — 접혀 있으면(owner-off) 근로자만 계산
function toggleTotalBillOwner(forceOpen) {
    const form = document.getElementById('totalBillForm');
    const open = forceOpen !== undefined ? forceOpen : form.classList.contains('owner-off');
    form.classList.toggle('owner-off', !open);
    const btn = document.getElementById('totalBillOwnerToggle');
    btn.textContent = open ? '－ 사업주 본인 빼기' : '＋ 사업주 본인도 넣기';
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

// 사업주 유형 선택(개인사업자/법인 유보수/법인 무보수) — 무보수는 보수 자체가 없어
// 생년월·급여 입력칸이 필요 없으므로 숨김. 나머지 둘은 계속 입력받음(항상 필수 — 선택사항 아님)
function toggleTotalBillOwnerInputs() {
    const ownerType = document.querySelector('input[name="totalBillOwnerType"]:checked').value;
    const row = document.getElementById('totalBillOwnerInputRow');
    const isUnpaid = ownerType === 'unpaidCorp';
    row.style.display = isUnpaid ? 'none' : 'flex';
    if (isUnpaid) {
        document.getElementById('totalBillOwnerAge60').checked = false;
        document.getElementById('totalBillOwnerSalary').value = '';
    }
}

// 사업주 본인의 국민연금·건강보험료를 유형별로 계산 (기본 "사업주" 화면의 computeOwnerShare와
// 별개 — 기본 화면은 개인사업자만 다루는 단순 계산으로 유지하고, 법인 대표 구분은 전문가용에서만 다룸)
// - 개인사업자: 별도 고용주가 없어 전액 본인(self) 혼자 부담, 법인(company) 몫은 0
// - 법인 대표(유보수): 일반 근로자처럼 본인(self)·법인(company)이 절반씩 — 총액(pension/health/longterm,
//   total)은 반드시 두 몫을 합친 전체 금액이어야 함(총 부과 금액 집계에 절반만 반영되면 안 됨)
// - 법인 대표(무보수): 보수가 없어 전부 0
function computeOwnerShareByType(ownerType, ownerSalary, ownerBirthDate) {
    if (ownerType === 'unpaidCorp' || ownerType === 'none') {
        return {
            selfPension: 0, selfHealth: 0, selfLongterm: 0,
            companyPension: 0, companyHealth: 0, companyLongterm: 0,
            pension: 0, health: 0, longterm: 0, total: 0,
            pensionExempt: false, pensionExemptNextMonth: false
        };
    }

    const { pensionExempt, pensionExemptNextMonth } = calculateExemptions(ownerBirthDate);
    const pensionBase = pensionBaseOf(ownerSalary);

    if (ownerType === 'individual') {
        const pension = pensionExempt ? 0 : floor10(pensionBase * RATES.pension);
        const health = healthPremiumOf(ownerSalary, false);
        const longterm = floor10(health * RATES.longterm);
        return {
            selfPension: pension, selfHealth: health, selfLongterm: longterm,
            companyPension: 0, companyHealth: 0, companyLongterm: 0,
            pension, health, longterm, total: pension + health + longterm,
            pensionExempt, pensionExemptNextMonth
        };
    }

    // paidCorp
    const halfPension = pensionExempt ? 0 : floor10(pensionBase * RATES.pension / 2);
    const halfHealth = healthPremiumOf(ownerSalary, true);
    const halfLongterm = floor10(halfHealth * RATES.longterm);
    return {
        selfPension: halfPension, selfHealth: halfHealth, selfLongterm: halfLongterm,
        companyPension: halfPension, companyHealth: halfHealth, companyLongterm: halfLongterm,
        pension: halfPension * 2, health: halfHealth * 2, longterm: halfLongterm * 2,
        total: (halfPension + halfHealth + halfLongterm) * 2,
        pensionExempt, pensionExemptNextMonth
    };
}

// 근로자 전원의 (공제분+부담분) + 사업주 본인 몫을 전부 합산해서, 실제 통합고지서와 맞는
// 항목별 총액 + 전체 합계를 계산 (두루누리 지원 전의 순수 부과 기준 금액)
function calculateTotalBill() {
    const rows = document.querySelectorAll('#totalBillWorkerRows .multi-worker-row');
    const industryIdx = document.getElementById('totalBillIndustryType').value;
    const stabilityRate = EMPLOYMENT_STABILITY_RATES[parseInt(document.getElementById('totalBillCompanySize').value || '0', 10)].rate;
    const errorEl = document.getElementById('totalBillInputError');
    const resultBox = document.getElementById('totalBillResult');

    const workers = [];
    let hasError = false;

    rows.forEach(row => {
        const salaryRaw = row.querySelector('.mw-salary').value.trim();

        if (!salaryRaw) {
            row.classList.remove('mw-row-error');
            return; // 완전히 빈 줄은 건너뜀
        }

        const workerSalary = parseMoney(salaryRaw);
        const bd = readAgeGroup(row.querySelector('.tb-age'));  // 나이 켜기/끄기 (생년월 대신)

        // 외국인으로 표시한 줄은 체류자격·국적까지 골라야 계산할 수 있음
        let foreign = null;
        if (row.querySelector('.tb-foreign-check').checked) {
            const visaIdx = row.querySelector('.tb-visa').value;
            const countryIdx = row.querySelector('.tb-country').value;
            if (visaIdx !== '' && countryIdx !== '' && workScopeOf(VISA_TYPES[parseInt(visaIdx, 10)]).kind !== 'none') {
                const visa = VISA_TYPES[parseInt(visaIdx, 10)];
                const country = PENSION_COUNTRIES[parseInt(countryIdx, 10)];
                foreign = {
                    visa, country,
                    pensionApplies: !visa.pensionExcluded && !country.exempt,
                    employmentMode: foreignerEmploymentMode(visa, row.querySelector('.tb-join').value === 'yes'),
                    ltcOff: !!visa.ltcOptOut && row.querySelector('.tb-ltc').value === 'yes',
                };
            } else {
                foreign = 'incomplete';
            }
        }

        if (!workerSalary || workerSalary <= 0 || foreign === 'incomplete') {
            row.classList.add('mw-row-error');
            hasError = true;
            return;
        }

        row.classList.remove('mw-row-error');
        workers.push({ salary: workerSalary, birthDate: bd, foreign });
    });

    if (hasError) {
        errorEl.textContent = '⚠️ 빨간색으로 표시된 줄의 급여를 확인해주세요. 외국인으로 표시한 줄은 체류자격과 국적도 골라야 해요.';
        errorEl.style.display = 'block';
        resultBox.style.display = 'none';
        return;
    }

    // 사업주 본인은 선택 — "사업주 본인도 넣기"로 펼쳤을 때만 계산에 넣음(접혀 있으면 근로자만)
    let ownerType = document.getElementById('totalBillForm').classList.contains('owner-off')
        ? 'none'
        : document.querySelector('input[name="totalBillOwnerType"]:checked').value;
    let ownerShare;
    let ownerBd = null;  // 사업주 본인 나이 켜기/끄기 — 화면 결과의 "사업주 본인" 줄에 표시

    if (ownerType === 'unpaidCorp' || ownerType === 'none') {
        ownerShare = computeOwnerShareByType(ownerType, 0, '');
    } else {
        const ownerSalaryRaw = document.getElementById('totalBillOwnerSalary').value.trim();
        ownerBd = { manual: true, pension: document.getElementById('totalBillOwnerAge60').checked, employment: false };
        const ownerSalaryVal = parseMoney(ownerSalaryRaw);

        if (!ownerSalaryVal || ownerSalaryVal <= 0) {
            errorEl.textContent = '⚠️ 사업주 본인의 기준급여를 올바르게 입력해주세요. 사업주 본인을 빼려면 "사업주 본인 빼기"를 누르세요.';
            errorEl.style.display = 'block';
            resultBox.style.display = 'none';
            return;
        }

        ownerShare = computeOwnerShareByType(ownerType, ownerSalaryVal, ownerBd);
    }

    errorEl.style.display = 'none';

    // PDF 저장 시 재사용할 수 있도록 근로자별 상세 계산 결과를 그대로 보관해둠
    totalBillWorkersCalc = workers.map(w => {
        const shares = w.foreign
            ? computeForeignerShares(w.salary, w.birthDate, industryIdx, w.foreign.pensionApplies, w.foreign.employmentMode, stabilityRate, w.foreign.ltcOff)
            : { w: computeWorkerShare(w.salary, w.birthDate), e: computeEmployerShare(w.salary, w.birthDate, industryIdx, stabilityRate) };
        return {
            salary: w.salary,
            birthDate: w.birthDate,
            foreign: w.foreign,
            workerShare: shares.w,
            employerShare: shares.e,
        };
    });
    totalBillOwnerCalc = { ownerType, salary: (ownerType === 'unpaidCorp' || ownerType === 'none') ? 0 : parseMoney(document.getElementById('totalBillOwnerSalary').value), ownerShare };
    totalBillIndustryIdx = industryIdx;
    totalBillStabilityRate = stabilityRate;

    let totalPension = 0, totalHealth = 0, totalLongterm = 0, totalEmployment = 0, totalAccident = 0;

    totalBillWorkersCalc.forEach(({ workerShare, employerShare }) => {
        totalPension += workerShare.pension + employerShare.pensionEmployer;
        totalHealth += workerShare.health + employerShare.healthEmployer;
        totalLongterm += workerShare.longterm + employerShare.longtermEmployer;
        totalEmployment += workerShare.employment + employerShare.employmentEmployer;
        totalAccident += (employerShare.accidentEmployer || 0);
    });

    // 사업주 본인은 국민연금·건강보험·장기요양만 해당(고용·산재보험 대상 아님)
    // ownerShare.pension/health/longterm은 유형과 무관하게 항상 "본인+법인 몫을 합친 전체 금액"임
    totalPension += ownerShare.pension;
    totalHealth += ownerShare.health;
    totalLongterm += ownerShare.longterm;

    const grandTotal = totalPension + totalHealth + totalLongterm + totalEmployment + totalAccident;

    resultBox.innerHTML = buildTotalBillResultHTML(grandTotal, ownerBd);
    resultBox.style.display = 'block';
}

const XP_INFO_ICON = '<svg class="xp-info-icon" aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>';
const XP_PDF_ICON = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>';

// {year, month} → "1985.04"
function birthLabel(bd) {
    return bd ? `${bd.year}.${String(bd.month).padStart(2, '0')}` : '';
}

// 한 달 총 부과 금액 — 화면 결과 (calculateTotalBill이 저장해 둔 totalBillWorkersCalc·totalBillOwnerCalc로 그림)
// 두루누리 적용 시 총액은 PDF와 같은 함수(hasDurunuri, computeDurunuriDeduction/Burden)로 계산
function buildTotalBillResultHTML(grandTotal, ownerBd) {
    const n = v => formatNumber(v);
    const { ownerType, salary: ownerSalary, ownerShare: os } = totalBillOwnerCalc;

    // 사업주 본인 몫의 자리: 법인 유보수는 본인 몫이 "근로자 공제분", 법인 몫이 "사업주 부담분"
    // 개인사업자는 전액 "사업주 부담분" (PDF 표와 같은 기준)
    const ownerW = ownerType === 'paidCorp'
        ? { pension: os.selfPension, health: os.selfHealth, longterm: os.selfLongterm }
        : { pension: 0, health: 0, longterm: 0 };
    const ownerE = { pension: os.pension - ownerW.pension, health: os.health - ownerW.health, longterm: os.longterm - ownerW.longterm };
    const ownerWTotal = ownerW.pension + ownerW.health + ownerW.longterm;
    const ownerETotal = ownerE.pension + ownerE.health + ownerE.longterm;

    const sumW = { pension: ownerW.pension, health: ownerW.health, longterm: ownerW.longterm, employment: 0, total: ownerWTotal };
    const sumE = { pension: ownerE.pension, health: ownerE.health, longterm: ownerE.longterm, employment: 0, accident: 0, total: ownerETotal };
    let durunuriSaving = 0;
    const durunuriNums = [];
    let accidentUnselected = false;

    let tableRows = '';
    let cards = '';
    const offDetails = [];  // 보험이 빠진 사람 — 명단 태그 대신 아래 "자세히"에 사람별로 (사용자 결정 2026-11-24)
    let permitCount = 0;    // 그중 허가가 있어야 일할 수 있는 체류자격인 사람
    totalBillWorkersCalc.forEach((w, idx) => {
        const d = w.workerShare;
        const b = w.employerShare;
        sumW.pension += d.pension; sumW.health += d.health; sumW.longterm += d.longterm; sumW.employment += d.employment; sumW.total += d.total;
        sumE.pension += b.pensionEmployer; sumE.health += b.healthEmployer; sumE.longterm += b.longtermEmployer;
        sumE.employment += b.employmentEmployer; sumE.accident += (b.accidentEmployer || 0); sumE.total += b.total;
        if (b.accidentEmployer === null) accidentUnselected = true;

        const dn = hasDurunuri(w.salary, d);
        if (dn) {
            durunuriSaving += (d.total - computeDurunuriDeduction(d, w.salary).total) + (b.total - computeDurunuriBurden(b).total);
            durunuriNums.push(`${idx + 1}번`);
        }

        // 적용 제외 항목은 0 대신 흐린 "제외", 비고에 사유
        const pensionOff = d.pensionExempt || (w.foreign && !w.foreign.pensionApplies);
        const pensionForeignOff = !d.pensionExempt && w.foreign && !w.foreign.pensionApplies;
        const employmentForeignOff = w.foreign && w.foreign.employmentMode === 'none' && w.foreign.visa.employment === 'excluded';

        // 명단에는 사람 구분용(두루누리·외국인) 태그만. 보험이 빠진 이유는 "자세히"로
        const tags = [];
        if (dn) tags.push('<span class="xp-tag dn">두루누리</span>');
        if (w.foreign) tags.push(`<span class="xp-tag fg">외국인 ${w.foreign.visa.code} · ${w.foreign.country.name}</span>`);
        const reasons = [];
        if (d.pensionExempt) reasons.push('만 60세 이상이라 국민연금 제외');
        else if (pensionForeignOff) reasons.push(`국민연금 제외(${w.foreign.visa.code} · ${w.foreign.country.name} 기준)`);
        if (employmentForeignOff) reasons.push(`고용보험 제외(${w.foreign.visa.code} 체류자격 기준)`);
        if (d.employmentExempt) reasons.push('65세 이후 입사라 실업급여 제외(사업주 고용안정·직업능력개발분만 부과)');
        if (w.foreign && w.foreign.employmentMode !== 'all' && !employmentForeignOff) {
            const kind = w.foreign.visa.employment;
            reasons.push(w.foreign.employmentMode === 'stabilityOnly' ? '실업급여 가입 신청 안 함(사업주 고용안정·직업능력개발분만 부과)'
                : kind === 'optional' ? '고용보험 가입 신청 안 함(0원)'
                : kind === 'reciprocal' ? '고용보험 상호주의 충족 여부를 알 수 없어 0원으로 계산'
                : '고용보험 제외');
        }
        if (w.foreign && w.foreign.ltcOff) reasons.push(`장기요양보험 가입제외 신청(건강보험은 유지)${w.foreign.visa.code === 'E-8' ? ' — E-8은 2026.5.12.부터 가능' : ''}`);
        // 허가를 받아야 일할 수 있는 체류자격(D-2·D-4·D-10·G-1 등) — 외국인 판정 화면의 노란 안내와 같은 전제
        const permitCase = w.foreign ? workPermitCase(w.foreign.visa) : '';
        if (permitCase) { reasons.unshift(`${permitCase}로 계산(${w.foreign.visa.code})`); permitCount++; }
        if (reasons.length) offDetails.push(`<li><b>${idx + 1}번</b> — ${reasons.join(', ')}</li>`);

        const offCell = '<td class="xp-off">제외</td>';
        tableRows += `
            <tr${w.foreign ? ' class="is-foreign"' : ''}>
                <td class="xp-num-col">${idx + 1}</td>
                <td class="xp-left">${ageLabel(w.birthDate)}</td>
                <td>${n(w.salary)}</td>
                ${pensionOff ? offCell : `<td>${n(d.pension)}</td>`}
                <td>${n(d.health)}</td>
                ${w.foreign && w.foreign.ltcOff ? offCell : `<td>${n(d.longterm)}</td>`}
                ${d.employmentExempt ? offCell : `<td${d.employment === 0 ? ' class="xp-off"' : ''}>${n(d.employment)}</td>`}
                <td class="xp-strong">${n(d.total)}</td>
                <td class="xp-strong">${n(b.total)}</td>
                <td class="xp-left xp-memo">${tags.join(' ')}</td>
            </tr>`;
        cards += `
            <li class="xp-card">
                <div class="xp-card-top"><span><b>${idx + 1}</b>${ageLabel(w.birthDate) ? ` · ${ageLabel(w.birthDate)}` : ''} ${tags.filter(t => !t.includes('xp-note')).join(' ')}</span><span>월 ${n(w.salary)}</span></div>
                <div class="xp-card-bottom"><span>근로자 <b>${n(d.total)}</b></span><span>사업주 <b>${n(b.total)}</b></span></div>
            </li>`;
    });

    const ownerTypeLabel = { individual: '개인사업자 · 본인 전액 부담', paidCorp: '법인 대표(보수 있음) · 연금·건강 본인·법인 절반씩', unpaidCorp: '법인 대표(보수 없음) · 지역가입자로 부과' }[ownerType];
    const ownerSalaryText = ownerType === 'unpaidCorp' ? '—' : n(ownerSalary);
    const ownerWCells = ownerType === 'paidCorp'
        ? `<td>${n(ownerW.pension)}</td><td>${n(ownerW.health)}</td><td>${n(ownerW.longterm)}</td><td class="xp-off">—</td><td class="xp-strong">${n(ownerWTotal)}</td>`
        : '<td colspan="5" class="xp-center xp-off">—</td>';
    const hasOwner = ownerType !== 'none';
    if (hasOwner) tableRows += `
        <tr class="xp-owner-row">
            <td colspan="2" class="xp-left"><b>사업주 본인</b> <span class="xp-sub-inline">${ageLabel(ownerBd)}</span></td>
            <td>${ownerSalaryText}</td>
            ${ownerWCells}
            <td class="xp-strong">${n(ownerETotal)}</td>
            <td class="xp-left xp-memo"><span class="xp-note">${ownerTypeLabel}</span></td>
        </tr>`;
    tableRows += `
        <tr class="xp-sum-row">
            <td colspan="3" class="xp-left">합계</td>
            <td>${n(sumW.pension)}</td><td>${n(sumW.health)}</td><td>${n(sumW.longterm)}</td><td>${n(sumW.employment)}</td>
            <td>${n(sumW.total)}</td><td>${n(sumE.total)}</td><td></td>
        </tr>`;
    if (hasOwner) cards += `
        <li class="xp-card xp-owner-row">
            <div class="xp-card-top"><span><b>사업주 본인</b>${ageLabel(ownerBd) ? ` · ${ageLabel(ownerBd)}` : ''} · ${ownerTypeLabel.split(' · ')[0]}</span><span>${ownerType === 'unpaidCorp' ? '' : `월 ${n(ownerSalary)}`}</span></div>
            <div class="xp-card-bottom">${ownerType === 'paidCorp'
                ? `<span>본인 <b>${n(ownerWTotal)}</b></span><span>법인 <b>${n(ownerETotal)}</b></span>`
                : ownerType === 'unpaidCorp'
                    ? `<span class="xp-off">지역가입자로 부과</span><span>직장 보험료 <b>0</b></span>`
                    : `<span></span><span>본인 부담 <b>${n(ownerETotal)}</b></span>`}</div>
        </li>`;

    const itemRow = (name, wv, ev) => `<tr><td>${name}</td><td${wv === null ? ' class="xp-off"' : ''}>${wv === null ? '—' : n(wv)}</td><td>${ev === null ? '<span class="xp-off">업종 미선택</span>' : n(ev)}</td><td class="xp-strong">${n((wv || 0) + (ev || 0))}</td></tr>`;

    const dnBlock = durunuriNums.length ? `
        <div class="xp-total-dn">
            <span class="xp-total-dn-label"><span class="xp-tag dn">두루누리 적용 시</span><span class="xp-total-dn-who">월급여 270만원 미만 ${durunuriNums.length}명 · ${durunuriNums.join(', ')}</span></span>
            <span class="xp-total-dn-amount">${n(grandTotal - durunuriSaving)}원</span>
        </div>` : '';

    const notes = [];
    if (totalBillWorkersCalc.some(w => w.foreign)) notes.push('외국인으로 표시한 근로자는 체류자격·국적 판정대로 국민연금·고용보험을 계산했어요.');
    {
        const limitSalaries = [...totalBillWorkersCalc.map(w => w.salary), totalBillOwnerCalc.salary].filter(v => v > 0);
        if (limitSalaries.some(v => premiumLimitNotes(v).length)) {
            notes.push(`급여가 상·하한을 벗어난 사람은 국민연금 기준소득월액 상·하한(${formatNumber(PENSION_BASE_LIMITS.min)}원~${formatNumber(PENSION_BASE_LIMITS.max)}원)과 건강보험료 상·하한을 적용해 계산했어요.`);
        }
        if (limitSalaries.some(v => premiumLimitNotes(v).some(t => t.includes('6월까지의 값')))) {
            notes.push(`국민연금 기준소득월액 상·하한은 ${rateYear}년 6월까지 값이에요. 7월 이후 값은 아직 발표 전이에요.`);
        }
    }
    notes.push((hasOwner ? '근로자 부담분과 사업주 부담분(사업주 본인 몫 포함)을 모두 합친 한 달 보험료 예상 금액이에요.' : '근로자 부담분과 사업주 부담분을 모두 합친 금액이에요. 사업주 본인 보험료는 넣지 않았어요.') + '<br><b>두루누리 지원금은 반영되지 않은 금액입니다.</b><br>산재보험료는 선택하신 업종 기준 요율로 계산한 참고용 금액이며, 정확한 산재보험료율은 근로복지공단(<a href="tel:1588-0075">1588-0075</a>)에 별도로 확인해주세요.');

    return `
        <div class="xp-summary">
            <div class="xp-summary-main">
                <div class="xp-total">
                    <div class="band-head"><p class="xp-total-label">총 고지 예상 금액</p><span class="year-badge">${rateYear}년 기준</span></div>
                    <p class="xp-total-amount">${n(grandTotal)}<span>원</span></p>
                    ${dnBlock}
                </div>
                <div class="xp-split">
                    <div><p>근로자 부담분</p><p class="xp-split-amount">${n(sumW.total)}원</p></div>
                    <div><p>사업주 부담분${hasOwner ? ' <span>(본인 몫 포함)</span>' : ''}</p><p class="xp-split-amount">${n(sumE.total)}원</p></div>
                </div>
            </div>
            <table class="xp-table xp-ins-table">
                <caption>보험별 합계 <span>(원)</span></caption>
                <thead><tr><th scope="col">항목</th><th scope="col"><span class="pc-only-inline">근로자 부담분</span><span class="m-only-inline">근로자</span></th><th scope="col"><span class="pc-only-inline">사업주 부담분</span><span class="m-only-inline">사업주</span></th><th scope="col">합계</th></tr></thead>
                <tbody>
                    ${itemRow('국민연금', sumW.pension, sumE.pension)}
                    ${itemRow('건강보험', sumW.health, sumE.health)}
                    ${itemRow('장기요양보험', sumW.longterm, sumE.longterm)}
                    ${itemRow('고용보험', sumW.employment, sumE.employment)}
                    ${itemRow('산재보험', null, accidentUnselected && sumE.accident === 0 ? null : sumE.accident)}
                    <tr class="xp-sum-row"><td>합계</td><td>${n(sumW.total)}</td><td>${n(sumE.total)}</td><td class="xp-sum-accent">${n(grandTotal)}</td></tr>
                </tbody>
            </table>
        </div>

        <div class="xp-workers">
            <h3 class="xp-h3">근로자별 내역 <span>(원)</span></h3>
            <div class="xp-table-wrap pc-only-block">
                <table class="xp-table xp-worker-table">
                    <thead>
                        <tr><th rowspan="2" scope="col" class="xp-num-col">#</th><th rowspan="2" scope="col" class="xp-left">나이</th><th rowspan="2" scope="col">월급여</th><th colspan="5" scope="colgroup" class="xp-center xp-group-head">근로자 공제분</th><th rowspan="2" scope="col">사업주 부담분</th><th rowspan="2" scope="col" class="xp-left xp-memo">비고</th></tr>
                        <tr><th scope="col">국민연금</th><th scope="col">건강</th><th scope="col">장기요양</th><th scope="col">고용</th><th scope="col">합계</th></tr>
                    </thead>
                    <tbody>${tableRows}</tbody>
                </table>
            </div>
            <ul class="xp-cards m-only-block">${cards}</ul>
            ${offDetails.length ? `
            <details class="calc-info xp-off-details">
                <summary><span>${XP_INFO_ICON}${permitCount ? '확인할' : '보험이 빠진'} 근로자 ${offDetails.length}명</span><span class="calc-info-more">자세히</span></summary>
                <ul>${offDetails.join('')}</ul>
            </details>` : ''}
        </div>

        <div class="xp-foot">
            <div class="xp-notes">
                <p class="xp-notes-title">참고</p>
                <ul>${notes.map(t => `<li>${XP_INFO_ICON}<span>${t}</span></li>`).join('')}</ul>
            </div>
            <div class="button-row xp-btn-row"><button class="btn-primary btn-pdf xp-pdf-btn" onclick="printTotalBill()">PDF로 저장<span class="xp-pdf-sub"> (근로자별 상세 내역 포함)</span></button><button class="btn-secondary" onclick="headerRefresh()">처음부터 다시</button></div>
        </div>`;
}

// 사업주가 내는 고용보험료에 두루누리 적용 — 실업급여분과 고용안정·직업능력개발분을 각각 80% 지원
// (한도도 각각: 230만원 × 요율 × 80% — 예: 실업급여 16,560원, 고용안정·직능 4,600원. 2026.10 실제 지원금 내역으로 확인)
// 고용안정·직능분만 내는 경우(만 65세 이상, E-9 실업급여 미가입 등)도 지원 — 지원 제외 사유에 해당하지 않으므로 (사용자 판단 2026.11.20)
function durunuriEmployerEmployment(s) {
    const unemployment = s.employmentUnemploymentEmployer;
    const stability = s.employmentEmployer - unemployment;
    const stabilityCap = Math.round(DURUNURI_CAPS.capBase * s.stabilityRate * 0.8);
    return {
        employment: durunuriSupportedAmount(unemployment, DURUNURI_CAPS.employmentWorker)
            + durunuriSupportedAmount(stability, stabilityCap),
        capped: durunuriCapApplied(unemployment, DURUNURI_CAPS.employmentWorker)
            || durunuriCapApplied(stability, stabilityCap),
    };
}

// PDF 저장용 — 화면 토글 상태와 무관하게 "두루누리를 적용했다면"의 금액을 그대로 계산 (대상자는 PDF에 항상 같이 표시)
// 두루누리 금액을 보여줄 사람인지: 월급여 270만원 미만 + 실제로 지원받을 보험료가 있어야 함
// (외국인 중 국민연금은 지원 없고 실업급여도 부과되지 않는 경우는 지원액이 0이라 제외)
function hasDurunuri(salary, share) {
    return salary < 2700000 && !share.durunuriNone;
}

function computeDurunuriDeduction(s, salary) {
    const noPensionSupport = s.pensionExempt || s.noPensionDurunuri;
    const pensionCapped = !noPensionSupport && durunuriCapApplied(s.pension, DURUNURI_CAPS.pension);
    const employmentCapped = !s.employmentExempt && durunuriCapApplied(s.employment, DURUNURI_CAPS.employmentWorker);
    const pension = noPensionSupport ? s.pension : durunuriSupportedAmount(s.pension, DURUNURI_CAPS.pension);
    const employment = s.employmentExempt ? s.employment : durunuriSupportedAmount(s.employment, DURUNURI_CAPS.employmentWorker);
    const total = pension + s.health + s.longterm + employment;
    const netPay = salary - total;
    return { pension, health: s.health, longterm: s.longterm, employment, total, netPay, pensionCapped, employmentCapped };
}

function computeDurunuriBurden(s) {
    const noPensionSupport = s.pensionExempt || s.noPensionDurunuri;
    const pensionCapped = !noPensionSupport && durunuriCapApplied(s.pensionEmployer, DURUNURI_CAPS.pension);
    const pension = noPensionSupport ? s.pensionEmployer : durunuriSupportedAmount(s.pensionEmployer, DURUNURI_CAPS.pension);
    const { employment, capped: employmentCapped } = durunuriEmployerEmployment(s);
    const accident = s.accidentEmployer || 0;
    const total = pension + s.healthEmployer + s.longtermEmployer + employment + accident;
    return { pension, health: s.healthEmployer, longterm: s.longtermEmployer, employment, accident, total, pensionCapped, employmentCapped };
}

// 근로자(단일) 계산 결과를 PDF로 저장 (브라우저 인쇄 기능 이용 — 서버 저장 없이 그대로 로컬에 저장됨)
// ---- PDF 공통 부품 ----

function prDateStr(date) {
    return `${date.getFullYear()}. ${date.getMonth() + 1}. ${date.getDate()}.`;
}

function prHeadHTML(title, metaLines) {
    return `
        <div class="pr-head">
            <div>
                <div class="pr-kicker">4대보험 계산 결과</div>
                <h1 class="pr-title">${title}</h1>
            </div>
            <div class="pr-meta">${[`${rateYear}년 요율 적용`, ...metaLines].filter(Boolean).map(line => `<span>${line}</span>`).join('')}</div>
        </div>`;
}

// items: [[항목명, 금액], ...]
function prCardHTML(label, total, items, isDurunuri) {
    return `
        <div class="pr-card${isDurunuri ? ' dn' : ''}">
            <div class="pr-card-label">${label}</div>
            <div class="pr-card-total">${formatNumber(total)}<small>원</small></div>
            <div class="pr-card-list">${items.map(([name, value]) => `<span>${name}</span><span>${formatNumber(value)}</span>`).join('')}</div>
        </div>`;
}

function prNotesHTML(lines, ctx) {
    return `<div class="pr-notes">${[...lines, pendingYearNote('했습니다', ctx)].filter(Boolean).map(line => `<p>※ ${line}</p>`).join('')}</div>`;
}

function prPct(percentValue) {
    return `${roundRate(percentValue)}%`;
}

function prDeductionHeadHTML(totalLabel = '공제 합계') {
    return `
        <thead><tr>
            <th>대상</th>
            <th>국민연금<span class="pr-rate">${prPct(RATES.pension / 2 * 100)}</span></th>
            <th>건강보험<span class="pr-rate">${prPct(RATES.health / 2 * 100)}</span></th>
            <th>장기요양<span class="pr-rate">건강보험료의 ${prPct(RATES.longterm * 100)}</span></th>
            <th>고용보험<span class="pr-rate">${prPct(RATES.employmentWorker * 100)}</span></th>
            <th>${totalLabel}</th>
            <th>4대보험<br>제외</th>
        </tr></thead>`;
}

// 사업주 표 고용보험 머리글 "0.9%+0.25%" 설명
function prEmploymentRateNote(stabilityRate) {
    return `사업주 고용보험 요율 ${prPct(RATES.employmentWorker * 100)}+${prPct(stabilityRate * 100)}는 실업급여분과 고용안정·직업능력개발분을 더한 것입니다.`;
}

function prBurdenHeadHTML(industry, stabilityRate = RATES.employmentStability) {
    return `
        <thead><tr>
            <th>대상</th>
            <th>국민연금<span class="pr-rate">${prPct(RATES.pension / 2 * 100)}</span></th>
            <th>건강보험<span class="pr-rate">${prPct(RATES.health / 2 * 100)}</span></th>
            <th>장기요양<span class="pr-rate">건강보험료의 ${prPct(RATES.longterm * 100)}</span></th>
            <th>고용보험<span class="pr-rate">${prPct(RATES.employmentWorker * 100)}+${prPct(stabilityRate * 100)}</span></th>
            <th>산재보험<span class="pr-rate">${industry ? prPct(accidentPermilleOf(industry) / 10) : '업종 미선택'}</span></th>
            <th>부담 합계</th>
        </tr></thead>`;
}

// 합계 줄 + (두루누리 대상이 있으면) 바로 아래 두루누리 합계 줄. values/dnValues는 숫자 배열, accentIdx는 빨간색으로 강조할 칸
function prSumRowsHTML(values, dnValues, accentIdx) {
    const cells = values.map((v, i) => `<td${i === accentIdx ? ' class="pr-accent"' : ''}>${formatNumber(v)}</td>`).join('');
    let html = `<tr class="pr-sum${dnValues ? ' pr-has-dn' : ''}"><th>합계</th>${cells}</tr>`;
    if (dnValues) {
        html += `<tr class="pr-dn pr-sum-dn"><th>두루누리 적용 시</th>${dnValues.map(v => `<td>${formatNumber(v)}</td>`).join('')}</tr>`;
    }
    return html;
}

function prWhoHTML(name, sub) {
    return `${name}<span class="pr-who">${sub}</span>`;
}

function prDurunuriCapNote(anyCapped) {
    return anyCapped
        ? `"(상한)" 표시는 월급여가 높아 지원금이 상한액(국민연금 ${formatNumber(DURUNURI_CAPS.pension)}원, 고용보험 ${formatNumber(DURUNURI_CAPS.employmentWorker)}원, 사업주 고용안정·직업능력개발 ${durunuriStabilityCapText()})까지만 적용된 경우입니다.`
        : '';
}

// 근로자(단일) 계산 결과를 PDF로 저장
function printResult(type) {
    if (type !== 'worker') return;
    lastPdfRender = () => printResult(type);
    pdfDnWorkers = null;

    const printArea = document.getElementById('printArea');
    const today = new Date();

    // 두루누리 지원 가능 대상이면(급여 270만원 미만) 화면 토글 상태와 무관하게 적용 시 금액도 함께 보여줌
    const dd = pdfShowDurunuri && salary < 2700000 ? computeDurunuriDeduction(calc, salary) : null;
    const anyCapped = dd && (dd.pensionCapped || dd.employmentCapped);
    const cap = capped => capped ? '<span class="pr-dn-cap"> (상한)</span>' : '';
    const dnCell = (value, capped) => dd ? `<td class="pr-dn-col">${formatNumber(value)}${cap(capped)}</td>` : '';

    const rows = [
        ['국민연금', calc.pensionExempt ? '면제' : prPct(RATES.pension / 2 * 100), calc.pension, dd && dd.pension, dd && dd.pensionCapped],
        ['건강보험', prPct(RATES.health / 2 * 100), calc.health, dd && dd.health, false],
        ['장기요양보험', `건강보험료의 ${prPct(RATES.longterm * 100)}`, calc.longterm, dd && dd.longterm, false],
        ['고용보험', calc.employmentExempt ? '면제' : prPct(RATES.employmentWorker * 100), calc.employment, dd && dd.employment, dd && dd.employmentCapped],
    ];

    printArea.innerHTML = `
        ${prHeadHTML('근로자 4대보험 공제 내역', [`${prDateStr(today)} 기준`, '금액 단위: 원'])}

        <section class="pr-keys">
            <div class="pr-key"><div class="pr-key-label">월급여</div><div class="pr-key-value">${formatNumber(salary)}<small>원</small></div></div>
            <div class="pr-key"><div class="pr-key-label">공제 합계</div><div class="pr-key-value pr-accent">${formatNumber(calc.total)}<small>원</small></div></div>
            <div class="pr-key"><div class="pr-key-label">4대보험 제외</div><div class="pr-key-value">${formatNumber(calc.netPay)}<small>원</small></div></div>
        </section>

        <h2 class="pr-h2">월급에서 공제하는 금액</h2>
        <table class="pr-table">
            <thead><tr>
                <th>항목</th>
                <th>공제액</th>
                ${dd ? '<th class="pr-dn-col">두루누리 적용 시</th>' : ''}
            </tr></thead>
            <tbody>
                ${rows.map(([name, rate, value, dnValue, capped]) => `
                <tr>
                    <td>${name}<span class="pr-rate">${rate}</span></td>
                    <td>${formatNumber(value)}</td>
                    ${dnCell(dnValue, capped)}
                </tr>`).join('')}
                <tr class="pr-sum">
                    <th>공제 합계</th>
                    <td class="pr-accent">${formatNumber(calc.total)}</td>
                    ${dd ? `<td class="pr-dn-col">${formatNumber(dd.total)}</td>` : ''}
                </tr>
                <tr>
                    <td class="pr-strong">4대보험 제외</td>
                    <td class="pr-strong">${formatNumber(calc.netPay)}</td>
                    ${dd ? `<td class="pr-dn-col pr-strong">${formatNumber(dd.netPay)}</td>` : ''}
                </tr>
            </tbody>
        </table>

        ${prNotesHTML([
            '이 계산 결과는 참고용이며, 실제 공제 금액은 담당 기관 확인에 따라 달라질 수 있습니다.',
            '각 보험료는 10원 미만을 절사했습니다.',
            calc.pensionExempt ? '' : '만 60세 미만 기준으로 계산했습니다.',
            ...premiumLimitNotesPdf([salary]).filter(t => !(calc.pensionExempt && t.startsWith('국민연금'))),
            calc.pensionExempt ? '만 60세 이상으로 보고 국민연금은 공제 대상에서 제외했습니다.' : '',
            calc.employmentExempt ? '65세 이후 입사로 보고 고용보험(실업급여)은 공제 대상에서 제외했습니다.' : '',
            dd ? '두루누리 적용 시 금액은 월급여 270만원 미만으로 지원 가능 대상일 때의 예상 금액입니다.' : '',
            dd ? '두루누리 지원은 국민연금·고용보험에만 적용되며, 실제 지원 여부는 국민연금공단·근로복지공단 확인이 필요합니다.' : '',
            prDurunuriCapNote(anyCapped),
        ], { salaries: [salary], pension: !calc.pensionExempt, health: true, employment: !calc.employmentExempt, durunuri: !!dd, accident: false })}
    `;

    showPdfPreview(`4대보험_내월급_${salary}원_${dateSlug(today)}`);
}

// 사업주(기본, 직원 1명) 계산 결과를 PDF로 — 화면과 같은 내용(사업주 부담 4대보험)만
function printEmployerBasic() {
    if (!empCalc) return;
    lastPdfRender = printEmployerBasic;
    pdfDnWorkers = null;

    const s = empCalc.share;
    const today = new Date();
    const industry = empCalc.industryIdx !== '' ? INDUSTRY_RATES[parseInt(empCalc.industryIdx, 10)] : null;
    let dd = pdfShowDurunuri && empCalc.salary < 2700000 ? computeDurunuriBurden(s) : null;
    if (dd && dd.total === s.total) dd = null;  // 지원받을 보험료가 없으면(예: 60·65세 이상) 두루누리 칸을 빼고 보여줌
    const ws = empCalc.workerShare;
    let wd = dd ? computeDurunuriDeduction(ws, empCalc.salary) : null;
    if (wd && wd.total === ws.total) wd = null;
    const wRows = [
        ['국민연금', ws.pensionExempt ? '면제' : prPct(RATES.pension / 2 * 100), ws.pension, wd && wd.pension, wd && wd.pensionCapped],
        ['건강보험', prPct(RATES.health / 2 * 100), ws.health, wd && wd.health, false],
        ['장기요양보험', `건강보험료의 ${prPct(RATES.longterm * 100)}`, ws.longterm, wd && wd.longterm, false],
        ['고용보험', ws.employmentExempt ? '면제' : prPct(RATES.employmentWorker * 100), ws.employment, wd && wd.employment, wd && wd.employmentCapped],
    ];
    const anyCapped = (dd && (dd.pensionCapped || dd.employmentCapped)) || (wd && (wd.pensionCapped || wd.employmentCapped));
    const cap = capped => capped ? '<span class="pr-dn-cap"> (상한)</span>' : '';
    const dnCell = (value, capped) => dd ? `<td class="pr-dn-col">${typeof value === 'number' ? formatNumber(value) : value}${cap(capped)}</td>` : '';
    const accidentText = s.accidentEmployer === null ? '업종 미선택' : formatNumber(s.accidentEmployer);

    const rows = [
        ['국민연금', s.pensionExempt ? '면제' : prPct(RATES.pension / 2 * 100), formatNumber(s.pensionEmployer), dd && dd.pension, dd && dd.pensionCapped],
        ['건강보험', prPct(RATES.health / 2 * 100), formatNumber(s.healthEmployer), dd && dd.health, false],
        ['장기요양보험', `건강보험료의 ${prPct(RATES.longterm * 100)}`, formatNumber(s.longtermEmployer), dd && dd.longterm, false],
        ['고용보험', s.employmentExempt ? `고용안정·직업능력개발 ${prPct(RATES.employmentStability * 100)}만` : `${prPct(RATES.employmentWorker * 100)}+${prPct(RATES.employmentStability * 100)}`, formatNumber(s.employmentEmployer), dd && dd.employment, dd && dd.employmentCapped],
        ['산재보험', industry ? prPct(accidentPermilleOf(industry) / 10) : '업종 미선택', accidentText, dd && accidentText, false],
    ];

    document.getElementById('printArea').innerHTML = `
        ${prHeadHTML('사업주 4대보험 부담 내역', [
            `${prDateStr(today)} 기준`,
            `업종: ${industry ? `${industry.name} · 산재 ${accidentRateText(industry)}` : '선택 안 함'}`,
            '금액 단위: 원',
        ])}

        <section class="pr-keys">
            <div class="pr-key"><div class="pr-key-label">직원 월급여</div><div class="pr-key-value">${formatNumber(empCalc.salary)}<small>원</small></div></div>
            <div class="pr-key"><div class="pr-key-label">사업주 부담 합계</div><div class="pr-key-value pr-accent">${formatNumber(s.total)}<small>원</small></div></div>
            ${dd ? `<div class="pr-key"><div class="pr-key-label">두루누리 적용 시</div><div class="pr-key-value">${formatNumber(dd.total)}<small>원</small></div></div>` : ''}
        </section>

        <h2 class="pr-h2">사업주가 내는 금액</h2>
        <table class="pr-table">
            <thead><tr>
                <th>항목</th>
                <th>부담액</th>
                ${dd ? '<th class="pr-dn-col">두루누리 적용 시</th>' : ''}
            </tr></thead>
            <tbody>
                ${rows.map(([name, rate, value, dnValue, capped]) => `
                <tr>
                    <td>${name}<span class="pr-rate">${rate}</span></td>
                    <td>${value}</td>
                    ${dnCell(dnValue, capped)}
                </tr>`).join('')}
                <tr class="pr-sum">
                    <th>부담 합계</th>
                    <td class="pr-accent">${formatNumber(s.total)}</td>
                    ${dd ? `<td class="pr-dn-col">${formatNumber(dd.total)}</td>` : ''}
                </tr>
            </tbody>
        </table>

        <h2 class="pr-h2">근로자 월급에서 공제하는 금액</h2>
        <table class="pr-table">
            <thead><tr>
                <th>항목</th>
                <th>공제액</th>
                ${wd ? '<th class="pr-dn-col">두루누리 적용 시</th>' : ''}
            </tr></thead>
            <tbody>
                ${wRows.map(([name, rate, value, dnValue, capped]) => `
                <tr>
                    <td>${name}<span class="pr-rate">${rate}</span></td>
                    <td>${formatNumber(value)}</td>
                    ${wd ? `<td class="pr-dn-col">${formatNumber(dnValue)}${cap(capped)}</td>` : ''}
                </tr>`).join('')}
                <tr class="pr-sum">
                    <th>공제 합계</th>
                    <td class="pr-accent">${formatNumber(ws.total)}</td>
                    ${wd ? `<td class="pr-dn-col">${formatNumber(wd.total)}</td>` : ''}
                </tr>
            </tbody>
        </table>

        <h2 class="pr-h2">사업주 + 근로자 합계</h2>
        <table class="pr-table">
            <thead><tr>
                <th>구분</th>
                <th>금액</th>
                ${dd ? '<th class="pr-dn-col">두루누리 적용 시</th>' : ''}
            </tr></thead>
            <tbody>
                <tr><td>사업주 부담</td><td>${formatNumber(s.total)}</td>${dd ? `<td class="pr-dn-col">${formatNumber(dd.total)}</td>` : ''}</tr>
                <tr><td>근로자 부담</td><td>${formatNumber(ws.total)}</td>${dd ? `<td class="pr-dn-col">${formatNumber(wd ? wd.total : ws.total)}</td>` : ''}</tr>
                <tr class="pr-sum">
                    <th>총 4대보험</th>
                    <td class="pr-accent">${formatNumber(s.total + ws.total)}</td>
                    ${dd ? `<td class="pr-dn-col">${formatNumber(dd.total + (wd ? wd.total : ws.total))}</td>` : ''}
                </tr>
            </tbody>
        </table>

        ${prNotesHTML([
            '이 계산 결과는 참고용이며, 실제 부과 금액은 담당 기관 확인에 따라 달라질 수 있습니다.',
            '각 보험료는 10원 미만을 절사했습니다.',
            s.pensionExempt ? '' : '직원이 만 60세 미만인 기준으로 계산했습니다.',
            ...premiumLimitNotesPdf([empCalc.salary]).filter(t => !(s.pensionExempt && t.startsWith('국민연금'))),
            `사업주가 내는 고용보험료는 실업급여분(${prPct(RATES.employmentWorker * 100)})과 고용안정·직업능력개발분(${prPct(RATES.employmentStability * 100)}, 근로자수 150인 미만 기업 기준)을 합한 금액입니다.`,
            s.pensionExempt ? '직원이 만 60세 이상으로 보고 국민연금은 제외했습니다.' : '',
            s.employmentExempt ? '직원이 65세 이후 입사로 보고 고용보험은 고용안정·직업능력개발분만 계산했습니다.' : '',
            industry ? '산재보험료는 선택한 업종 요율로 계산한 참고 금액이며, 실제 업종 분류는 근로복지공단이 정합니다.' : '업종을 선택하지 않아 산재보험료는 계산하지 않았습니다.',
            dd ? '두루누리 적용 시 금액은 월급여 270만원 미만으로 지원 가능 대상일 때의 예상 금액입니다.' : '',
            dd ? '사업주가 내는 고용보험료는 실업급여분과 고용안정·직업능력개발분 모두 두루누리가 적용됩니다.' : '',
            dd ? '두루누리 실제 지원 여부는 국민연금공단·근로복지공단 확인이 필요합니다.' : '',
            prDurunuriCapNote(anyCapped),
        ], { salaries: [empCalc.salary], pension: !s.pensionExempt, health: true, employment: !s.employmentExempt, durunuri: !!dd, accident: !!industry })}
    `;

    showPdfPreview(`4대보험_사업주부담_${empCalc.salary}원_${dateSlug(today)}`);
}

// PDF용 표 한 줄(근로자 또는 사업주 본인) 생성 — 두루누리 대상이면 바로 아래에 적용 시 금액 줄도 같이 만듦
function buildPrintRowPair(label, salary, d, b, dnOff = false) {
    const eligible = !dnOff && pdfShowDurunuri && hasDurunuri(salary, d);
    const rowClass = eligible ? ' class="pr-has-dn"' : '';
    const accidentCell = value => b.accidentEmployer === null
        ? '<td class="pr-na">업종 미선택</td>'
        : `<td>${formatNumber(value)}</td>`;

    let deductionRow = `
        <tr${rowClass}>
            <td>${label}</td>
            <td>${formatNumber(d.pension)}</td>
            <td>${formatNumber(d.health)}</td>
            <td>${formatNumber(d.longterm)}</td>
            <td>${formatNumber(d.employment)}</td>
            <td class="pr-strong">${formatNumber(d.total)}</td>
            <td>${formatNumber(d.netPay)}</td>
        </tr>`;
    let burdenRow = `
        <tr${rowClass}>
            <td>${label}</td>
            <td>${formatNumber(b.pensionEmployer)}</td>
            <td>${formatNumber(b.healthEmployer)}</td>
            <td>${formatNumber(b.longtermEmployer)}</td>
            <td>${formatNumber(b.employmentEmployer)}</td>
            ${accidentCell(b.accidentEmployer)}
            <td class="pr-strong">${formatNumber(b.total)}</td>
        </tr>`;

    // 두루누리 지원이 반영됐을 때의 "이 사람 몫" — 대상이 아니면(급여 270만원 이상)
    // 원래 금액 그대로, 대상이면 지원 적용된 금액. effDeduction/effBurden은 표별
    // 합계 줄(두루누리 적용 시)에, effPension 등 합친 값은 총 부과 금액 집계에 씀
    let capped = false;
    let effDeduction = { pension: d.pension, health: d.health, longterm: d.longterm, employment: d.employment, total: d.total, netPay: d.netPay };
    let effBurden = { pension: b.pensionEmployer, health: b.healthEmployer, longterm: b.longtermEmployer, employment: b.employmentEmployer, accident: b.accidentEmployer || 0, total: b.total };

    if (eligible) {
        const dd = computeDurunuriDeduction(d, salary);
        const bb = computeDurunuriBurden(b);
        const ddCapped = dd.pensionCapped || dd.employmentCapped;
        const bbCapped = bb.pensionCapped || bb.employmentCapped;
        capped = ddCapped || bbCapped;
        const dnLabel = isCapped => `두루누리 적용${isCapped ? '<span class="pr-dn-cap"> (상한)</span>' : ''}`;

        deductionRow += `
            <tr class="pr-dn">
                <td>${dnLabel(ddCapped)}</td>
                <td>${formatNumber(dd.pension)}</td>
                <td>${formatNumber(dd.health)}</td>
                <td>${formatNumber(dd.longterm)}</td>
                <td>${formatNumber(dd.employment)}</td>
                <td class="pr-strong">${formatNumber(dd.total)}</td>
                <td>${formatNumber(dd.netPay)}</td>
            </tr>`;
        burdenRow += `
            <tr class="pr-dn">
                <td>${dnLabel(bbCapped)}</td>
                <td>${formatNumber(bb.pension)}</td>
                <td>${formatNumber(bb.health)}</td>
                <td>${formatNumber(bb.longterm)}</td>
                <td>${formatNumber(bb.employment)}</td>
                ${accidentCell(bb.accident)}
                <td class="pr-strong">${formatNumber(bb.total)}</td>
            </tr>`;

        effDeduction = dd;
        effBurden = bb;
    }

    const effPension = effDeduction.pension + effBurden.pension;
    const effHealth = effDeduction.health + effBurden.health;
    const effLongterm = effDeduction.longterm + effBurden.longterm;
    const effEmployment = effDeduction.employment + effBurden.employment;
    const effAccident = effBurden.accident || 0;

    return { deductionRow, burdenRow, capped, effDeduction, effBurden, effPension, effHealth, effLongterm, effEmployment, effAccident };
}

// 전문가용 "한 달 총 부과 금액"을 PDF로 저장 — 화면에는 항목별 총합만 보이지만,
// PDF에는 근로자별(+사업주 본인) 상세 내역까지 전부 펼쳐서 보여줌
function printTotalBill() {
    if (totalBillWorkersCalc.length === 0 && !totalBillOwnerCalc) return;
    lastPdfRender = printTotalBill;
    pdfDnWorkers = totalBillWorkersCalc;

    const printArea = document.getElementById('printArea');
    const today = new Date();

    const industry = totalBillIndustryIdx !== '' ? INDUSTRY_RATES[parseInt(totalBillIndustryIdx, 10)] : null;

    let deductionRows = '';
    let burdenRows = '';
    let sumDeduction = 0, sumDeductionPension = 0, sumDeductionHealth = 0, sumDeductionLongterm = 0, sumDeductionEmployment = 0, sumNetPay = 0;
    let sumBurden = 0, sumBurdenPension = 0, sumBurdenHealth = 0, sumBurdenLongterm = 0, sumBurdenEmployment = 0, sumBurdenAccident = 0;
    // 두루누리 지원이 반영됐을 때의 총 고지 금액 집계용 (대상 아닌 근로자·사업주 본인은 원래 금액 그대로 더해짐)
    let effPension = 0, effHealth = 0, effLongterm = 0, effEmployment = 0, effAccident = 0;
    // 두루누리 지원이 반영됐을 때의 표별(공제분/부담분) 합계 — 표 안의 "두루누리 적용 시" 합계 줄용
    let effSumDeductionPension = 0, effSumDeductionHealth = 0, effSumDeductionLongterm = 0, effSumDeductionEmployment = 0, effSumDeduction = 0, effSumNetPay = 0;
    let effSumBurdenPension = 0, effSumBurdenHealth = 0, effSumBurdenLongterm = 0, effSumBurdenEmployment = 0, effSumBurdenAccident = 0, effSumBurden = 0;
    let anyDurunuriCapped = false;

    totalBillWorkersCalc.forEach((w, idx) => {
        const d = w.workerShare;
        const b = w.employerShare;

        sumDeduction += d.total;
        sumDeductionPension += d.pension;
        sumDeductionHealth += d.health;
        sumDeductionLongterm += d.longterm;
        sumDeductionEmployment += d.employment;
        sumNetPay += d.netPay;

        sumBurden += b.total;
        sumBurdenPension += b.pensionEmployer;
        sumBurdenHealth += b.healthEmployer;
        sumBurdenLongterm += b.longtermEmployer;
        sumBurdenEmployment += b.employmentEmployer;
        sumBurdenAccident += (b.accidentEmployer || 0);

        const foreignTag = w.foreign ? ` · 외국인 ${w.foreign.visa.code} ${w.foreign.country.name}` : '';
        const result = buildPrintRowPair(prWhoHTML(`근로자 ${idx + 1}`, `월 ${formatNumber(w.salary)}${foreignTag}`), w.salary, d, b, w.dnOff);
        deductionRows += result.deductionRow;
        burdenRows += result.burdenRow;
        if (result.capped) anyDurunuriCapped = true;

        effPension += result.effPension;
        effHealth += result.effHealth;
        effLongterm += result.effLongterm;
        effEmployment += result.effEmployment;
        effAccident += result.effAccident;

        effSumDeductionPension += result.effDeduction.pension;
        effSumDeductionHealth += result.effDeduction.health;
        effSumDeductionLongterm += result.effDeduction.longterm;
        effSumDeductionEmployment += result.effDeduction.employment;
        effSumDeduction += result.effDeduction.total;
        effSumNetPay += result.effDeduction.netPay;

        effSumBurdenPension += result.effBurden.pension;
        effSumBurdenHealth += result.effBurden.health;
        effSumBurdenLongterm += result.effBurden.longterm;
        effSumBurdenEmployment += result.effBurden.employment;
        effSumBurdenAccident += (result.effBurden.accident || 0);
        effSumBurden += result.effBurden.total;
    });

    // 사업주 본인 — 유형에 따라 표에 들어가는 자리가 다름
    // 개인사업자: 전액을 "사업주 부담" 표에만 한 줄로. 법인 유보수: 본인 몫은 "근로자 공제" 표에,
    // 법인 몫은 "사업주 부담" 표에 각각 한 줄씩(일반 근로자와 동일한 구조). 무보수: 0원 한 줄만 참고로 표시.
    const os = totalBillOwnerCalc.ownerShare;
    const ownerTypeLabel = { individual: '개인사업자', paidCorp: '법인 대표(보수 있음)', unpaidCorp: '법인 대표(보수 없음)' }[totalBillOwnerCalc.ownerType];
    const ownerSalaryLabel = totalBillOwnerCalc.ownerType === 'unpaidCorp' ? '보수 없음' : `월 ${formatNumber(totalBillOwnerCalc.salary)}`;
    const ownerLabel = prWhoHTML('사업주 본인', `${ownerTypeLabel} · ${ownerSalaryLabel}`);

    if (totalBillOwnerCalc.ownerType === 'paidCorp') {
        const selfTotal = os.selfPension + os.selfHealth + os.selfLongterm;
        deductionRows += `
            <tr>
                <td>${ownerLabel}</td>
                <td>${formatNumber(os.selfPension)}</td>
                <td>${formatNumber(os.selfHealth)}</td>
                <td>${formatNumber(os.selfLongterm)}</td>
                <td class="pr-na">해당없음</td>
                <td class="pr-strong">${formatNumber(selfTotal)}</td>
                <td>${formatNumber(totalBillOwnerCalc.salary - selfTotal)}</td>
            </tr>`;
        sumDeduction += selfTotal;
        sumDeductionPension += os.selfPension;
        sumDeductionHealth += os.selfHealth;
        sumDeductionLongterm += os.selfLongterm;
        sumNetPay += totalBillOwnerCalc.salary - selfTotal;
        // 사업주 본인은 두루누리 대상이 아니라 "두루누리 적용 시" 합계에도 원래 금액 그대로 더함
        effSumDeductionPension += os.selfPension;
        effSumDeductionHealth += os.selfHealth;
        effSumDeductionLongterm += os.selfLongterm;
        effSumDeduction += selfTotal;
        effSumNetPay += totalBillOwnerCalc.salary - selfTotal;

        const companyTotal = os.companyPension + os.companyHealth + os.companyLongterm;
        burdenRows += `
            <tr>
                <td>${ownerLabel}</td>
                <td>${formatNumber(os.companyPension)}</td>
                <td>${formatNumber(os.companyHealth)}</td>
                <td>${formatNumber(os.companyLongterm)}</td>
                <td class="pr-na">해당없음</td>
                <td class="pr-na">해당없음</td>
                <td class="pr-strong">${formatNumber(companyTotal)}</td>
            </tr>`;
        sumBurden += companyTotal;
        sumBurdenPension += os.companyPension;
        sumBurdenHealth += os.companyHealth;
        sumBurdenLongterm += os.companyLongterm;
        effSumBurdenPension += os.companyPension;
        effSumBurdenHealth += os.companyHealth;
        effSumBurdenLongterm += os.companyLongterm;
        effSumBurden += companyTotal;
    } else if (totalBillOwnerCalc.ownerType !== 'none') {
        // 개인사업자(전액) 또는 무보수(0원) — 둘 다 "사업주 부담" 표 한 줄로
        burdenRows += `
            <tr>
                <td>${ownerLabel}</td>
                <td>${formatNumber(os.pension)}</td>
                <td>${formatNumber(os.health)}</td>
                <td>${formatNumber(os.longterm)}</td>
                <td class="pr-na">해당없음</td>
                <td class="pr-na">해당없음</td>
                <td class="pr-strong">${formatNumber(os.total)}</td>
            </tr>`;
        sumBurden += os.total;
        sumBurdenPension += os.pension;
        sumBurdenHealth += os.health;
        sumBurdenLongterm += os.longterm;
        effSumBurdenPension += os.pension;
        effSumBurdenHealth += os.health;
        effSumBurdenLongterm += os.longterm;
        effSumBurden += os.total;
    }

    // 사업주 본인은 어떤 유형이든 두루누리 지원 대상이 아니므로, 원래 금액(os.pension 등,
    // 본인+법인 몫을 합친 전체 금액) 그대로 두루누리 적용 시 집계에도 똑같이 더함
    // (고용·산재보험은 사업주 본인에게 애초에 없는 항목이라 effEmployment/effAccident는 그대로 둠)
    effPension += os.pension;
    effHealth += os.health;
    effLongterm += os.longterm;

    const grandTotal = sumDeductionPension + sumBurdenPension
        + sumDeductionHealth + sumBurdenHealth
        + sumDeductionLongterm + sumBurdenLongterm
        + sumDeductionEmployment + sumBurdenEmployment
        + sumBurdenAccident;
    const grandPension = sumDeductionPension + sumBurdenPension;
    const grandHealth = sumDeductionHealth + sumBurdenHealth;
    const grandLongterm = sumDeductionLongterm + sumBurdenLongterm;
    const grandEmployment = sumDeductionEmployment + sumBurdenEmployment;

    const effGrandTotal = effPension + effHealth + effLongterm + effEmployment + effAccident;
    const anyEligible = pdfShowDurunuri && totalBillWorkersCalc.some(w => !w.dnOff && hasDurunuri(w.salary, w.workerShare));
    const anyForeign = totalBillWorkersCalc.some(w => w.foreign);
    const anyReciprocal = totalBillWorkersCalc.some(w => w.foreign && w.foreign.visa.employment === 'reciprocal');

    const anyExempt = totalBillWorkersCalc.some(w =>
        w.workerShare.pensionExempt || w.workerShare.employmentExempt ||
        w.workerShare.pensionExemptNextMonth || w.workerShare.employmentExemptNextMonth
    ) || os.pensionExempt || os.pensionExemptNextMonth;
    const ownerDisclaimer = {
        individual: '사업주 본인(개인사업자)은 별도 고용주가 없어 국민연금·건강보험을 전액 본인이 부담하는 것으로 계산했습니다.',
        paidCorp: '사업주 본인(법인 대표, 보수 있음)은 국민연금·건강보험을 본인·법인이 절반씩 부담하는 것으로 계산했습니다.',
        unpaidCorp: '사업주 본인(법인 대표, 보수 없음)은 보수가 없어 직장가입자 보험료를 0원으로 계산했습니다(지역가입자로 부과).',
        none: '사업주 본인 보험료는 넣지 않고 근로자 부담분과 사업주 부담분만 계산했습니다.'
    }[totalBillOwnerCalc.ownerType];
    const pdfHasOwner = totalBillOwnerCalc.ownerType !== 'none';

    printArea.innerHTML = `
        ${prHeadHTML('예상 보험료 상세 계산', [
            `${prDateStr(today)} 기준`,
            `업종: ${industry ? `${industry.name} · 산재 ${accidentRateText(industry)}` : '선택 안 함'}`,
            `근로자수: ${EMPLOYMENT_STABILITY_RATES.find(r => r.rate === totalBillStabilityRate).label}`,
            '금액 단위: 원',
        ])}

        <section class="pr-cards">
            ${prCardHTML('총 고지 예상 금액', grandTotal, [
                ['국민연금', grandPension], ['건강보험', grandHealth], ['장기요양보험', grandLongterm],
                ['고용보험', grandEmployment], ['산재보험', sumBurdenAccident],
            ], false)}
            ${anyEligible ? prCardHTML('두루누리 적용 시 총액', effGrandTotal, [
                ['국민연금', effPension], ['건강보험', effHealth], ['장기요양보험', effLongterm],
                ['고용보험', effEmployment], ['산재보험', effAccident],
            ], true) : ''}
        </section>
        ${anyEligible ? '<p class="pr-caption">두루누리 적용 시 총액은 아래 표에 두루누리 적용 줄이 있는 근로자의 국민연금·고용보험에만 지원금을 반영한 금액입니다.</p>' : ''}

        <h2 class="pr-h2">근로자별 상세 <span>· 근로자 부담분</span></h2>
        <table class="pr-table">
            ${prDeductionHeadHTML('근로자<br>부담 합계')}
            <tbody>
                ${deductionRows}
                ${prSumRowsHTML(
                    [sumDeductionPension, sumDeductionHealth, sumDeductionLongterm, sumDeductionEmployment, sumDeduction, sumNetPay],
                    anyEligible ? [effSumDeductionPension, effSumDeductionHealth, effSumDeductionLongterm, effSumDeductionEmployment, effSumDeduction, effSumNetPay] : null,
                    4
                )}
            </tbody>
        </table>

        <h2 class="pr-h2">근로자별 상세 <span>· 사업주 부담분</span></h2>
        <table class="pr-table">
            ${prBurdenHeadHTML(industry, totalBillStabilityRate)}
            <tbody>
                ${burdenRows}
                ${prSumRowsHTML(
                    [sumBurdenPension, sumBurdenHealth, sumBurdenLongterm, sumBurdenEmployment, sumBurdenAccident, sumBurden],
                    anyEligible ? [effSumBurdenPension, effSumBurdenHealth, effSumBurdenLongterm, effSumBurdenEmployment, effSumBurdenAccident, effSumBurden] : null,
                    5
                )}
            </tbody>
        </table>

        ${prNotesHTML([
            '이 계산 결과는 참고용이며, 실제 신고·부과 금액은 담당 기관 확인에 따라 달라질 수 있습니다.',
            anyEligible ? '"두루누리 적용 시" 금액은 대상 근로자의 국민연금·고용보험에 지원금을 반영한 참고 금액이며, 실제 지원 여부는 국민연금공단·근로복지공단 확인이 필요합니다.' : '',
            anyEligible ? '사업주가 내는 고용보험료는 실업급여분과 고용안정·직업능력개발분 모두 두루누리가 적용됩니다.' : '',
            prDurunuriCapNote(anyDurunuriCapped),
            '표의 요율은 기본 요율이며, 각 보험료는 10원 미만을 절사했습니다.',
            prEmploymentRateNote(totalBillStabilityRate),
            ...premiumLimitNotesPdf([...totalBillWorkersCalc.map(w => w.salary), totalBillOwnerCalc.salary].filter(v => v > 0))
                .map(t => t.includes('계산했습니다.') ? '급여가 상·하한을 벗어난 사람은 ' + t.replace('계산했습니다.', '계산했습니다(해당자만).') : t),
            anyExempt ? `65세 이후 입사자는 고용보험 중 사업주 고용안정·직업능력개발분(${prPct(totalBillStabilityRate * 100)})만 부과됩니다.` : '',
            anyExempt ? '나이(60세 이상·65세 이후 입사)로 제외된 항목이 있는 경우, 금액에는 이미 반영되어 있어 표의 기본 요율과 다를 수 있습니다.' : '',
            industry ? '산재보험료는 선택한 업종 요율로 계산한 참고 금액이며, 실제 업종 분류는 근로복지공단이 정합니다.' : '업종을 선택하지 않아 산재보험료는 계산하지 않았습니다.',
            anyForeign ? '외국인 근로자는 체류자격·국적 판정에 따라 국민연금·고용보험을 계산했습니다(적용 제외·미가입이면 0원).' : '',
            anyForeign && pdfShowDurunuri ? '외국인은 국민연금 두루누리 지원 대상이 아니며, 고용보험 두루누리는 내국인과 같이 적용됩니다.' : '',
            totalBillWorkersCalc.some(w => w.foreign && w.foreign.ltcOff) ? '장기요양보험 가입제외를 신청한 외국인 근로자(D-3·E-8·E-9·H-2)는 장기요양보험을 0원으로 계산했습니다(건강보험은 유지). E-8은 2026년 5월 12일부터 가입제외가 가능합니다.' : '',
            permitVisaNotePdf(totalBillWorkersCalc),
            anyReciprocal ? '체류자격 D-7·D-8·D-9는 상호주의 충족 여부를 알 수 없어 고용보험을 0원으로 계산했습니다. 충족되면 내국인과 같이 부과됩니다.' : '',
            !pdfHasOwner ? '' : pdfShowDurunuri
                ? '사업주 본인은 고용보험·산재보험 가입 대상이 아니며, 두루누리 지원 대상도 아닙니다.'
                : '사업주 본인은 고용보험·산재보험 가입 대상이 아닙니다.',
            ownerDisclaimer,
        ], { salaries: [...totalBillWorkersCalc.map(w => w.salary), totalBillOwnerCalc.salary], pension: true, health: true, employment: true, durunuri: !!anyEligible, accident: !!industry })}
    `;

    showPdfPreview(`4대보험_예상보험료상세계산_${dateSlug(today)}`);
}

// 처음부터 다시 — 첫 화면 입력·결과·나이 켜기/끄기를 모두 지움 (근로자/사업주 전환 단추는 그대로)
function clearMainFields() {
    document.getElementById('mainSalary').value = '';
    document.getElementById('employerIndustryType').value = '';
    document.getElementById('mainInputError').style.display = 'none';
    ageOver60 = false;
    ageOver65 = false;
    syncAgeToggles();
    salary = 0;
    calc = {};
    empCalc = null;
    durunuriApplied = false;
    empDurunuriApplied = false;
    showMainResult();
}

function clearExpertFields() {
    document.getElementById('foreignerVisa').value = '';
    document.getElementById('foreignerCountry').value = '';
    foreignerAge = { manual: true, pension: false, employment: false };
    document.getElementById('foreignerSalary').value = '';
    document.getElementById('foreignerIndustryType').value = '';
    document.getElementById('foreignerCompanySize').value = '0';
    document.querySelector('input[name="foreignerJoin"][value="no"]').checked = true;
    document.getElementById('foreignerJoinRow').style.display = 'none';
    document.querySelector('input[name="foreignerLtc"][value="no"]').checked = true;
    document.getElementById('foreignerLtcRow').style.display = 'none';
    resetForeignerResult();

    document.getElementById('totalBillIndustryType').value = '';
    document.getElementById('totalBillCompanySize').value = '0';
    document.querySelector('input[name="totalBillOwnerType"][value="individual"]').checked = true;
    document.getElementById('totalBillOwnerInputRow').style.display = 'flex';
    toggleTotalBillOwner(false);
    document.getElementById('totalBillOwnerAge60').checked = false;
    document.getElementById('totalBillOwnerSalary').value = '';
    document.getElementById('totalBillWorkerRows').innerHTML = '';
    updateTotalBillCount();
    document.getElementById('totalBillInputError').style.display = 'none';
    document.getElementById('totalBillResult').style.display = 'none';
    document.getElementById('totalBillResult').innerHTML = '';

    totalBillWorkersCalc = [];
    totalBillOwnerCalc = null;
    totalBillIndustryIdx = '';

    clearInsuranceFields();
    if (typeof rpClearAll === 'function') rpClearAll();
}

// 처음부터 다시 — 첫 화면 입력을 지우고 맨 위로
function restart() {
    clearMainFields();
    showStep('step2');
}

// 헤더의 새로고침 버튼 — 페이지를 다시 불러오지 않고, 지금 보고 있는 화면의 입력·결과만 지움
// (홈 화면에 추가해서 앱처럼 쓸 때 브라우저 새로고침이 없어서 대신 쓰는 버튼)
function headerRefresh() {
    const activeStep = document.querySelector('.step.active');
    if (!activeStep) return;

    if (activeStep.id === 'step2') {
        clearMainFields();
    } else if (activeStep.id === 'stepExpert') {
        clearExpertFields();
        // 지금 보던 계산 화면은 그대로 두고 빈 입력칸으로 다시 열어 줌 (총 부과는 근로자 입력 줄 2개 다시 생성)
        const view = activeStep.dataset.view;
        if (view && view !== 'list') openExpertItem(view);
    }
}

// 숫자 천 단위 콤마
function formatNumber(num) {
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// PDF 저장 시 파일명으로 쓰기 좋은 날짜 문자열 (예: 20260904)
function dateSlug(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}${m}${d}`;
}

// ---- PDF 미리보기 / 저장 ----
// 인쇄 창에서 "PDF로 저장"을 고르는 걸 모르는 사람이 많고, 아이폰 홈 화면 앱 모드는 인쇄 자체가 안 돼서
// 보고서를 화면에 먼저 보여주고(캡처해도 되게), PDF 파일은 브라우저에서 직접 만들어 내려받거나 공유함

let pdfState = { filename: '', file: null, job: 0 };

// PDF에 두루누리 금액을 넣을지 (사무실에서 대상 아닌 거래처에 보낼 때 끄려고). 끄면 계산기를 다시 열 때까지 유지
let pdfShowDurunuri = true;
let lastPdfRender = null;  // 체크박스를 바꾸면 같은 PDF를 다시 그리기 위해 마지막으로 연 PDF 함수를 기억

let pdfDnWorkers = null;   // 근로자별 두루누리 체크 대상 (여러 명 PDF일 때만). 고른 값은 다시 계산하면 초기화됨

// 금액상 지원 가능해도 실제 대상이 아닌 근로자는 PDF에서 뺄 수 있게 함
function togglePdfWorkerDurunuri(idx, checked) {
    pdfDnWorkers[idx].dnOff = !checked;
    const scroll = document.getElementById('pdfPreviewScroll');
    const top = scroll.scrollTop;
    if (lastPdfRender) lastPdfRender();
    scroll.scrollTop = top;
    document.getElementById(`pdfDnWorker${idx}`).focus({ preventScroll: true });
}

// 2명 이상 대상일 때만 근로자 체크를 보여줌 (1명이면 위의 체크박스와 같은 일을 함)
function renderPdfDnWorkers() {
    const box = document.getElementById('pdfDnWorkers');
    const eligible = (pdfDnWorkers || []).map((w, idx) => ({ w, idx })).filter(({ w }) => hasDurunuri(w.salary, w.workerShare));
    if (!pdfShowDurunuri || eligible.length < 2) {
        box.style.display = 'none';
        box.innerHTML = '';
        return;
    }
    box.innerHTML = eligible.map(({ w, idx }) => `<label><input type="checkbox" id="pdfDnWorker${idx}"${w.dnOff ? '' : ' checked'} onchange="togglePdfWorkerDurunuri(${idx}, this.checked)">근로자 ${idx + 1}</label>`).join('');
    box.style.display = '';
}

function togglePdfDurunuri(on) {
    pdfShowDurunuri = on;
    if (lastPdfRender) lastPdfRender();
}

function showPdfPreview(filename) {
    document.getElementById('pdfContent').innerHTML = document.getElementById('printArea').innerHTML;
    // 두루누리 대상자가 아예 없는 보고서에서는 체크박스를 숨김 (꺼 둔 상태면 다시 켤 수 있게 보여줌)
    const hasDnContent = document.querySelector('#printArea .pr-dn, #printArea .pr-card.dn, #printArea .pr-dn-col');
    document.getElementById('pdfDnToggle').checked = pdfShowDurunuri;
    // 근로자를 전부 빼서 두루누리 줄이 없어져도 다시 고를 수 있게 체크박스는 남김
    const anyWorkerDn = (pdfDnWorkers || []).some(w => hasDurunuri(w.salary, w.workerShare));
    document.getElementById('pdfDnToggleRow').style.display = (!pdfShowDurunuri || hasDnContent || anyWorkerDn) ? '' : 'none';
    renderPdfDnWorkers();
    document.getElementById('pdfPreview').style.display = 'flex';
    document.body.style.overflow = 'hidden';
    document.getElementById('pdfPreviewScroll').scrollTop = 0;
    document.querySelector('.pdf-preview-hint').textContent = '화면을 캡처해도 돼요.';
    // 아이폰 홈 화면 앱 모드는 인쇄 창을 띄울 수 없어서 인쇄 버튼을 숨김
    document.getElementById('pdfPrintBtn').style.display = window.navigator.standalone ? 'none' : '';
    layoutPdfSheet();

    pdfState = { filename, file: null, job: pdfState.job + 1 };
    const job = pdfState.job;
    setPdfSaveButton(false, 'PDF 준비 중…');
    buildPdfFile(filename)
        .then(file => {
            if (job !== pdfState.job) return; // 그사이 닫거나 다른 미리보기를 열었으면 버림
            pdfState.file = file;
            setPdfSaveButton(true, 'PDF로 저장');
        })
        .catch(() => {
            if (job !== pdfState.job) return;
            setPdfSaveButton(false, 'PDF 만들기 실패');
            document.querySelector('.pdf-preview-hint').textContent = 'PDF 파일을 만들지 못했어요(인터넷 연결 확인). 화면을 캡처하거나 "인쇄"를 이용해 주세요.';
        });
}

function setPdfSaveButton(enabled, text) {
    const btn = document.getElementById('pdfSaveBtn');
    btn.disabled = !enabled;
    btn.textContent = text;
}

function closePdfPreview() {
    pdfState.job++;
    document.getElementById('pdfPreview').style.display = 'none';
    document.body.style.overflow = '';
    document.querySelector('.pdf-preview-hint').textContent = '화면을 캡처해도 돼요.';
}

// A4 종이(210mm)를 화면 폭에 맞게 줄여서 보여줌 (줄인 만큼 바깥 상자 크기도 맞춰야 스크롤이 맞음)
function layoutPdfSheet() {
    const scroll = document.getElementById('pdfPreviewScroll');
    const wrap = document.getElementById('pdfSheetWrap');
    const sheet = document.getElementById('pdfSheet');
    sheet.style.transform = 'none';
    const sheetWidth = sheet.offsetWidth;
    const available = scroll.clientWidth - 24;
    const scale = Math.min(1, available / sheetWidth);
    sheet.style.transform = `scale(${scale})`;
    wrap.style.width = `${sheetWidth * scale}px`;
    wrap.style.height = `${sheet.offsetHeight * scale}px`;
}

window.addEventListener('resize', () => {
    if (document.getElementById('pdfPreview').style.display !== 'none') layoutPdfSheet();
});

// 기존 방식(브라우저 인쇄). 파일명 기본값으로 쓰이도록 문서 제목을 잠깐 바꿔서 인쇄
function printFromPreview() {
    const originalTitle = document.title;
    document.title = pdfState.filename;
    window.addEventListener('afterprint', () => {
        document.title = originalTitle;
    }, { once: true });
    setTimeout(() => window.print(), 100);
}

// 휴대폰은 공유 창(파일에 저장·카톡 등), PC는 바로 내려받기
// (공유 창은 버튼을 누른 그 순간에 열어야 해서, 파일을 미리 만들어 둔 뒤 여기서는 바로 씀)
function savePdfFile() {
    const file = pdfState.file;
    if (!file) return;
    const isTouch = window.matchMedia('(pointer: coarse)').matches;
    if (isTouch && navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: pdfState.filename }).catch(() => {});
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

// PDF 라이브러리는 처음 PDF를 만들 때 한 번만 불러옴 (실패하면 다음에 다시 시도할 수 있게 기록을 지움)
const loadedScripts = {};
function loadScriptOnce(src) {
    if (!loadedScripts[src]) {
        loadedScripts[src] = new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = src;
            s.onload = resolve;
            s.onerror = () => { delete loadedScripts[src]; s.remove(); reject(); };
            document.head.appendChild(s);
        });
    }
    return loadedScripts[src];
}

// 외부 서버에 기대지 않도록 계산기 폴더(lib)에 같이 둠 (둘 다 MIT 라이선스 — 파일 맨 위 저작권 표시는 지우지 말 것)
const PDF_LIBS = [
    'lib/html2canvas.min.js',  // html2canvas 1.4.1
    'lib/jspdf.umd.min.js',    // jsPDF 2.5.1
];

// 보고서를 화면 밖에 실제 크기(본문 폭 178mm = A4 210mm − 여백 16mm×2)로 한 번 더 그려서 그림으로 바꾸고,
// A4 한 장 높이씩 잘라 PDF 쪽마다 붙임. 표 줄 중간이 잘리지 않게 줄이 시작하는 위치에서만 자름
async function buildPdfFile(filename) {
    await loadScriptOnce(PDF_LIBS[0]);
    await loadScriptOnce(PDF_LIBS[1]);

    const holder = document.createElement('div');
    holder.className = 'pdf-content';
    holder.style.cssText = 'position:fixed; left:-10000px; top:0; width:178mm; background:#fff;';
    holder.innerHTML = document.getElementById('printArea').innerHTML;
    document.body.appendChild(holder);

    try {
        const widthPx = holder.offsetWidth;
        const heightPx = holder.offsetHeight;
        const pageHeightPx = widthPx * 265 / 178; // 본문 높이 265mm (297 − 16×2)

        // 잘라도 되는 위치: 각 덩어리가 시작하는 높이 (두루누리 줄은 위 사람 줄과 붙어 있어야 하므로 제외)
        const top = holder.getBoundingClientRect().top;
        const cuts = [...holder.querySelectorAll('.pr-h2, .pr-cards, .pr-keys, .pr-keep, .pr-notes, .pr-notes p, tbody tr:not(.pr-dn)')]
            .filter(el => !(el.matches('tbody tr') && !el.previousElementSibling))
            .map(el => el.getBoundingClientRect().top - top)
            .filter(y => y > 0)
            .sort((a, b) => a - b);

        const pages = [];
        let start = 0;
        while (start < heightPx - 1) {
            const limit = start + pageHeightPx;
            if (limit >= heightPx) { pages.push([start, heightPx]); break; }
            const fits = cuts.filter(y => y > start + 1 && y <= limit);
            const end = fits.length ? fits[fits.length - 1] : limit;
            pages.push([start, end]);
            start = end;
        }

        // 아이폰은 캔버스 크기 한도(약 1,600만 화소)가 있어서 긴 보고서는 배율을 낮춤
        const scale = Math.min(2, Math.sqrt(15000000 / (widthPx * heightPx)));
        const canvas = await window.html2canvas(holder, { scale, backgroundColor: '#ffffff', useCORS: true, logging: false });

        const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
        pages.forEach(([from, to], i) => {
            const slice = document.createElement('canvas');
            slice.width = canvas.width;
            slice.height = Math.round((to - from) * scale);
            slice.getContext('2d').drawImage(canvas, 0, Math.round(from * scale), canvas.width, slice.height, 0, 0, canvas.width, slice.height);
            if (i > 0) pdf.addPage();
            pdf.addImage(slice.toDataURL('image/jpeg', 0.92), 'JPEG', 16, 16, 178, (to - from) * 178 / widthPx);
        });

        return new File([pdf.output('blob')], `${filename}.pdf`, { type: 'application/pdf' });
    } finally {
        holder.remove();
    }
}

// 퍼센트 숫자를 소수점 3자리까지 깔끔하게 반올림 (0.1314*100 같은 계산에서
// 생기는 13.139999999999999 같은 부동소수점 오차를 없애기 위함)
function roundRate(percentValue) {
    return Math.round(percentValue * 1000) / 1000;
}

// 요율을 "(4.75%)" 형식 문자열로 변환
function formatRate(percentValue) {
    return `(${roundRate(percentValue)}%)`;
}

// 상세 계산에 들어오기 직전 화면("이전"으로 돌아갈 곳)과, 목록을 거치지 않고 계산 화면으로 바로 들어왔는지
let expertOrigin = 'step2';
let expertDirect = false;

// 상세 계산 진입 — openItem을 주면 그 계산 화면으로 바로, 없으면 계산 목록
function goToExpert(openItem) {
    const from = document.body.dataset.step;
    expertOrigin = from && from !== 'stepExpert' ? from : 'step2';
    openItem = openItem || 'totalBill';
    expertDirect = true;
    populateForeignerDropdowns();
    clearExpertFields();
    showStep('stepExpert');
    openExpertItem(openItem);
}

// 상단 "이전": 바로 앞에 보던 화면으로
// - 목록에서 고른 계산 화면 → 목록
// - 다른 화면의 링크로 바로 들어온 계산 화면, 또는 목록 → 들어오기 전 화면
function goBack() {
    const xp = document.getElementById('stepExpert');
    if (document.body.dataset.step === 'stepExpert') {
        if (xp.dataset.view !== 'list' && !expertDirect) {
            showExpertList();
            return;
        }
        showStep(expertOrigin);
        return;
    }
    showStep('step2');
}

// 체류자격·국적 드롭다운을 페이지 로드 시 한 번만 채워두면 됨
function populateForeignerDropdowns() {
    const visaSelect = document.getElementById('foreignerVisa');
    if (visaSelect.options.length === 0) {
        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = '체류자격을 선택해주세요';
        visaSelect.appendChild(placeholder);

        VISA_TYPES.forEach((visa, idx) => {
            const option = document.createElement('option');
            option.value = idx;
            option.textContent = `${visa.code} (${visa.name})`;
            visaSelect.appendChild(option);
        });
    }

    const countrySelect = document.getElementById('foreignerCountry');
    if (countrySelect.options.length === 0) {
        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = '선택 안 함';
        countrySelect.appendChild(placeholder);

        PENSION_COUNTRIES.forEach((country, idx) => {
            const option = document.createElement('option');
            option.value = idx;
            option.textContent = country.name;
            countrySelect.appendChild(option);
        });
    }
}

// 상세 계산 항목 (새 계산을 넣을 때 여기와 index.html의 목록·≡ 메뉴에 함께 추가)
const EXPERT_ITEMS = ['totalBill', 'foreigner', 'insurance', 'report'];

// 계산 화면 위 큰 제목 아래 설명 한 줄
const EXPERT_SUBS = {
    totalBill: '여러 명의 보험료를 업종·근로자수까지 넣어 한 번에 계산해요.',
    foreigner: '체류자격·국적별로 4대보험 대상인지 확인하고, 보험료도 계산해요.',
    insurance: '보고 싶은 보험만 골라서 바로 계산해요.',
    report: '※ 입력한 내용은 서버에 저장되지 않습니다.'
};

// 계산 목록 화면 — 입력·결과 내용은 지우지 않음 (다시 들어가면 그대로)
function showExpertList() {
    const xp = document.getElementById('stepExpert');
    xp.dataset.view = 'list';
    EXPERT_ITEMS.forEach(k => document.getElementById(`${k}Expand`).classList.remove('open'));
    window.scrollTo(0, 0);
}

// 계산 하나만 보이는 화면 — 맨 위 ≡ 버튼에 지금 계산 이름을 보여줌
function openExpertItem(type) {
    const xp = document.getElementById('stepExpert');
    xp.dataset.view = type;
    EXPERT_ITEMS.forEach(k => {
        document.getElementById(`${k}Expand`).classList.toggle('open', k === type);
        document.getElementById(`${k}Block`).classList.toggle('current', k === type);
    });
    // 위 큰 제목·설명과 전환 단추
    document.getElementById('xpHeroTitle').textContent =
        document.querySelector(`#${type}OptionBtn .xp-toggle-title`).textContent;
    document.getElementById('xpHeroSub').textContent = EXPERT_SUBS[type];
    document.querySelectorAll('.xp-switch .calc-switch-btn').forEach(b => {
        const on = b.dataset.key === type;
        b.classList.toggle('current', on);
        b.setAttribute('aria-pressed', on);
    });
    document.getElementById('xpHeroSub').classList.toggle('rp-notice', type === 'report');
    if (type === 'totalBill') initTotalBillWorkerRows();
    if (type === 'report') rpEnter();
    window.scrollTo(0, 0);
}

function buildForeignerEmploymentHTML(visa) {
    const label = `"${visa.code}(${visa.name})"`;
    let status;
    let excluded = false;
    let details = '';
    let reason;

    switch (visa.employment) {
        case 'full':
            status = '가입 대상';
            reason = `체류자격 ${label}은 고용보험 당연 적용 대상이에요. 사업주가 일반 피보험자격 취득신고를 하면 돼요.`;
            break;
        case 'reciprocal':
            status = '확인 필요';
            reason = `체류자격 ${label}은 상호주의를 충족하면 고용보험 당연 적용 대상이에요. 근로자의 본국 법령이 대한민국 국민에게 고용보험에 상응하는 보험료·급여를 적용하지 않는 나라라면 적용되지 않으니, 취득신고 전에 국적별 상호주의 여부를 꼭 확인해주세요.`;
            break;
        case 'partial':
            status = '일부 가입 대상';  // 칸에는 배지 대신 아래 두 줄 안내를 보여줌 (frBadge 안 씀)
            details = `
                <div class="fr-subrows">
                    <div class="fr-subrow"><span>고용안정·직업능력개발</span><span class="fr-chip in">의무 가입</span></div>
                    <div class="fr-subrow"><span>실업급여</span><span class="fr-chip part">근로자 신청 시 가입</span></div>
                </div>`;
            reason = `체류자격 ${label}은 고용안정·직업능력개발사업만 당연 적용이고, 실업급여는 근로자가 별도로 가입을 신청한 경우에만 적용돼요. 취득신고 시 실업급여 희망 여부를 따로 확인해주세요. 실업급여에 가입하지 않으면 근로자 공제분(실업급여 요율)은 없고, 사업주는 고용안정·직업능력개발 부분만 부담해요.`;
            break;
        case 'optional':
            status = '원하면 가입';
            reason = `체류자격 ${label}은 고용보험 임의 적용 대상이에요. 근로자가 가입을 원하면 「외국인 고용보험 가입신청서」를 제출해야 하고, 신청하면 실업급여와 고용안정·직업능력개발이 함께 적용돼요. 신청하지 않으면 고용보험 전체가 적용되지 않아요.`;
            break;
        default:
            status = '제외 대상';
            excluded = true;
            reason = `체류자격 ${label}은 원칙적으로 고용보험 적용 제외 대상이에요.`;
    }

    // 칸 안에서 바로 알 수 있게: 일부 가입이면 무엇을 고를 수 있는지 이름 아래에 짧게
    const title = visa.employment === 'optional' ? `고용보험<span class="fr-verdict-sub">${withJikneungTip('실업급여·직능 포함')}</span>`
        : '고용보험';
    const kind = excluded ? 'out' : visa.employment === 'full' ? 'in' : visa.employment === 'reciprocal' ? 'check' : 'part';
    // E-9·H-2: 배지 하나로는 "일부"가 무엇인지 알기 어려워서 두 줄로 풀어 씀
    const badge = visa.employment === 'partial'
        ? `<div class="fr-split"><span>고안직능 의무가입${termTipHTML('고안직능', '고용안정·직업능력개발사업')}</span><span>실업급여 선택가입</span></div>`
        : frBadge(kind, status);
    return { title, badge, details, reason };
}

// 줄인 말 뒤에 붙는 ⓘ — 누르면 원래 말을 말풍선으로 보여줌 (다시 누르거나 바깥을 누르면 닫힘)
function termTipHTML(short, full) {
    return `<button type="button" class="term-tip" aria-expanded="false" aria-label="${short} 뜻 보기" data-short="${short}" data-full="${full}" onclick="toggleTermTip(event, this)">i</button>`;
}

// 말풍선은 페이지 맨 바깥에 하나만 둠 — 카드의 반투명 효과(backdrop-filter) 안에 두면 화면 기준 위치가 어긋남
function termPopEl() {
    let pop = document.getElementById('termPop');
    if (!pop) {
        pop = document.createElement('div');
        pop.id = 'termPop';
        pop.className = 'term-pop';
        pop.setAttribute('role', 'tooltip');
        pop.hidden = true;
        document.body.appendChild(pop);
    }
    return pop;
}

// "직능" 뒤에 ⓘ를 붙임 (화면용 — PDF에는 누를 수 없어서 안 붙임)
// ("고용안정·직능"처럼 앞에 고용안정이 있으면 직능 = 직업능력개발사업만, 단독이면 고용안정·직업능력개발사업 전체)
function withJikneungTip(text) {
    const full = text.includes('고용안정·직능') ? '직업능력개발사업' : '고용안정·직업능력개발사업';
    return text.replace('직능', `직능${termTipHTML('직능', full)}`);
}

function toggleTermTip(event, btn) {
    event.stopPropagation();
    event.preventDefault();
    const pop = termPopEl();
    const open = btn.getAttribute('aria-expanded') !== 'true';
    closeTermTips();
    if (!open) return;
    pop.innerHTML = `<b>${btn.dataset.short}</b> = ${btn.dataset.full}`;
    pop.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    // 표 칸·좁은 칸 안에서도 잘리지 않게 화면 기준으로 띄우고, 화면 밖으로 나가지 않게 좌우를 맞춤
    const r = btn.getBoundingClientRect();
    const left = Math.min(Math.max(r.left - 10, 12), window.innerWidth - pop.offsetWidth - 12);
    pop.style.left = `${Math.max(left, 12)}px`;
    pop.style.top = `${r.bottom + 6}px`;
}

function closeTermTips() {
    const pop = document.getElementById('termPop');
    if (pop) pop.hidden = true;
    document.querySelectorAll('.term-tip').forEach(b => b.setAttribute('aria-expanded', 'false'));
}

document.addEventListener('click', e => {
    if (!e.target.closest('.term-pop')) closeTermTips();
});
// 화면을 밀면 말풍선이 제자리에 떠 있지 않도록 닫음
window.addEventListener('scroll', closeTermTips, { passive: true });

// 판정 배지 — 빨강·초록 없이 채움 정도와 아이콘으로 구분 (가입=파랑 채움+체크, 일부=옅은 파랑+반원, 제외=회색 점선+빼기)
function frBadge(kind, text) {
    const icon = {
        in: '<path d="m5 12 4 4L19 6"/>',
        part: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16Z" fill="currentColor"/>',
        out: '<path d="M6 12h12"/>',
        check: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.4"/><path d="M12 17h.01"/>',
    }[kind];
    return `<span class="fr-badge ${kind}"><svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${icon}</svg>${text}</span>`;
}

// 실업급여(또는 고용보험 전체)를 근로자가 신청해야 가입되는 체류자격만 "가입 신청 여부"를 물어봄
function toggleForeignerJoinRow() {
    const visaIdx = document.getElementById('foreignerVisa').value;
    const row = document.getElementById('foreignerJoinRow');
    const visa = visaIdx === '' ? null : VISA_TYPES[parseInt(visaIdx, 10)];

    const ltcRow = document.getElementById('foreignerLtcRow');
    ltcRow.style.display = visa && visa.ltcOptOut ? 'block' : 'none';
    if (!visa || !visa.ltcOptOut) document.querySelector('input[name="foreignerLtc"][value="no"]').checked = true;
    if (!visa || (visa.employment !== 'partial' && visa.employment !== 'optional')) {
        row.style.display = 'none';
        return;
    }
    document.getElementById('foreignerJoinLabel').textContent = visa.employment === 'partial'
        ? '실업급여 가입을 신청했나요? (고용안정·직업능력개발은 의무 가입)'
        : '고용보험 가입을 신청했나요? (신청하면 실업급여·고용안정·직업능력개발 모두 가입)';
    row.style.display = 'block';
}

// 고용보험을 어디까지 부과할지: all = 내국인과 같이 전부, stabilityOnly = 사업주 고용안정·직능분만, none = 0원
// D-7~9(상호주의)는 국가별 충족 여부를 알 수 없어서 미충족으로 보고 0원으로 계산함 (사용자 결정)
function foreignerEmploymentMode(visa, joined) {
    switch (visa.employment) {
        case 'full': return 'all';
        case 'partial': return joined ? 'all' : 'stabilityOnly';
        case 'optional': return joined ? 'all' : 'none';
        default: return 'none';
    }
}

// 내국인 계산을 그대로 한 뒤 국민연금·고용보험만 외국인 판정에 맞게 바꿈 (건강보험·장기요양·산재는 그대로)
// ltcOff: D-3·E-8·E-9·H-2가 장기요양보험 가입제외를 신청한 경우 — 장기요양만 0원, 건강보험은 그대로
function computeForeignerShares(salary, birthDate, industryIdx, pensionApplies, employmentMode, stabilityRate, ltcOff) {
    const w = { ...computeWorkerShare(salary, birthDate) };
    const e = { ...computeEmployerShare(salary, birthDate, industryIdx, stabilityRate) };
    if (ltcOff) {
        w.longterm = 0;
        e.longtermEmployer = 0;
    }

    if (!pensionApplies) {
        w.pension = 0;
        e.pensionEmployer = 0;
    }
    if (employmentMode === 'stabilityOnly') {
        w.employment = 0;
        e.employmentEmployer -= e.employmentUnemploymentEmployer;
        e.employmentUnemploymentEmployer = 0;
    } else if (employmentMode === 'none') {
        w.employment = 0;
        e.employmentEmployer = 0;
        e.employmentUnemploymentEmployer = 0;
    }

    w.total = w.pension + w.health + w.longterm + w.employment;
    w.netPay = salary - w.total;
    e.total = e.pensionEmployer + e.healthEmployer + e.longtermEmployer + e.employmentEmployer + (e.accidentEmployer || 0);

    // 두루누리: 외국인은 국민연금 지원 없음, 고용보험은 부과되는 만큼 지원 (고용안정·직능분만 내도 지원)
    const noSupportAtAll = employmentMode === 'none';
    w.noPensionDurunuri = e.noPensionDurunuri = true;
    w.durunuriNone = e.durunuriNone = noSupportAtAll;
    return { w, e };
}

function buildForeignerCalcHTML(salary, visa, pensionApplies, employmentMode, w, e, ltcOff) {
    const n = v => formatNumber(v);
    // 나이 스위치: 국민연금이 적용될 때 60세, 고용보험 실업급여까지 낼 때 65세 (첫 화면처럼 결과 줄 안에서 바로)
    const age60 = pensionApplies ? ageSwitchHTML(60, foreignerAge.pension, 'setForeignerAge') : '';
    const age65 = employmentMode === 'all' ? ageSwitchHTML(65, foreignerAge.employment, 'setForeignerAge') : '';
    const sub = text => `<span class="fr-cell-sub">${text}</span>`;
    const employmentZeroReason = {
        stabilityOnly: '실업급여 미가입',
        none: { reciprocal: '상호주의 미확인', optional: '미가입' }[visa.employment] || '적용 제외',
    }[employmentMode];

    const pensionCell = (amount, exempt) => !pensionApplies ? `0${sub('적용 제외')}`
        : exempt ? `0${sub('60세 이상 면제')}` : n(amount);
    const workerEmploymentCell = employmentMode !== 'all' ? `0${sub(employmentZeroReason)}`
        : w.employmentExempt ? `0${sub('65세 이후 입사')}` : n(w.employment);
    const employerEmploymentCell = employmentMode === 'stabilityOnly' || (employmentMode === 'all' && e.employmentExempt)
        ? `${n(e.employmentEmployer)}${sub(withJikneungTip('고용안정·직능분만'))}`
        : employmentMode === 'none' ? `0${sub(employmentZeroReason)}` : n(e.employmentEmployer);
    const accidentCell = e.accidentEmployer === null ? '<span class="xp-off">업종 미선택</span>' : n(e.accidentEmployer);

    const dn = computeForeignerDurunuri(salary, w, e);
    const dnRows = dn ? `
                    <tr class="fr-dn-row"><td>두루누리 적용 시 고용보험</td><td>${n(dn.workerEmployment)}</td><td>${n(dn.employerEmployment)}</td></tr>
                    <tr class="fr-dn-row"><td>두루누리 적용 시 합계</td><td class="xp-strong">${n(dn.workerTotal)}</td><td class="xp-strong">${n(dn.employerTotal)}</td></tr>
                    <tr class="fr-dn-row"><td>두루누리 적용 시 4대보험 제외</td><td>${n(salary - dn.workerTotal)}</td><td></td></tr>` : '';

    const notes = [
        dn ? durunuriCapNoticeText(false, dn.capped, true).replace(/^※\s*/, '') : '',
        ltcOff ? '장기요양보험은 가입제외 신청으로 0원이에요. 건강보험·산재보험은 내국인과 같은 기준으로 계산했어요.' : '건강보험·장기요양보험·산재보험은 내국인과 같은 기준으로 계산했어요.',
        ltcOff && visa.code === 'E-8' ? 'E-8(계절근로)은 2026년 5월 12일부터 장기요양보험 가입제외를 신청할 수 있어요.' : '',
        ...premiumLimitNotes(salary).filter(t => !(t.startsWith('국민연금') && (!pensionApplies || w.pensionExempt))),
        employmentMode === 'none' && visa.employment === 'reciprocal'
            ? '상호주의 충족 여부를 알 수 없어 고용보험을 0원으로 계산했어요. 본국 법령상 충족되면 내국인과 같이 부과돼요.' : '',
        '외국인은 국민연금 두루누리 지원 대상이 아니에요.',
        salary < 2700000 && employmentMode === 'none' ? '고용보험이 부과되지 않아 고용보험 두루누리 지원도 없어요.' : '',
    ].filter(Boolean);

    return `
        <div>
            <h3 class="xp-h3">보험료 계산 <span>(월급여 ${n(salary)}원 · 원)</span></h3>
            <table class="xp-table fr-table">
                <thead><tr><th scope="col">항목</th><th scope="col">근로자 공제</th><th scope="col">사업주 부담</th></tr></thead>
                <tbody>
                    <tr><td>국민연금${age60}</td><td>${pensionCell(w.pension, w.pensionExempt)}</td><td>${pensionCell(e.pensionEmployer, e.pensionExempt)}</td></tr>
                    <tr><td>건강보험</td><td>${n(w.health)}</td><td>${n(e.healthEmployer)}</td></tr>
                    <tr><td>장기요양보험</td><td>${ltcOff ? `0${sub('가입제외 신청')}` : n(w.longterm)}</td><td>${ltcOff ? `0${sub('가입제외 신청')}` : n(e.longtermEmployer)}</td></tr>
                    <tr><td>고용보험${age65}</td><td>${workerEmploymentCell}</td><td>${employerEmploymentCell}</td></tr>
                    <tr><td>산재보험</td><td class="xp-off">—</td><td>${accidentCell}</td></tr>
                    <tr class="xp-sum-row"><td>합계</td><td class="xp-sum-accent">${n(w.total)}</td><td class="xp-sum-accent">${n(e.total)}</td></tr>
                    <tr class="fr-net-row"><td>4대보험 제외</td><td>${n(w.netPay)}</td><td></td></tr>${dnRows}
                </tbody>
            </table>
        </div>
        <ul class="fr-notes">${notes.map(t => `<li><span class="fr-mark" aria-hidden="true">※</span><span>${t}</span></li>`).join('')}</ul>`;
}

// 외국인 두루누리: 국민연금 지원 없음, 고용보험은 부과되는 만큼 내국인과 같이 지원(고용안정·직능분만 내도). 대상 아니면 null
function computeForeignerDurunuri(salary, w, e) {
    if (!hasDurunuri(salary, w)) return null;
    const workerEmployment = durunuriSupportedAmount(w.employment, DURUNURI_CAPS.employmentWorker);
    const workerCapped = durunuriCapApplied(w.employment, DURUNURI_CAPS.employmentWorker);
    const { employment: employerEmployment, capped: employerCapped } = durunuriEmployerEmployment(e);
    return {
        workerEmployment,
        employerEmployment,
        workerTotal: w.total - w.employment + workerEmployment,
        employerTotal: e.total - e.employmentEmployer + employerEmployment,
        capped: workerCapped || employerCapped,
    };
}

let foreignerCalc = null;  // 외국인 단독 계산 결과 (PDF 저장 시 재사용)

function printForeigner() {
    if (!foreignerCalc) return;
    lastPdfRender = printForeigner;
    pdfDnWorkers = null;
    const { visa, country, joined, pensionApplies, employmentMode, salary, industry, w, e, sizeIdx, stabilityRate, ltcOff } = foreignerCalc;
    const today = new Date();
    const dn = pdfShowDurunuri ? computeForeignerDurunuri(salary, w, e) : null;
    const cell = n => `<td>${formatNumber(n)}</td>`;
    const rows = buildPrintRowPair(prWhoHTML('근로자', `월 ${formatNumber(salary)} · ${visa.code}${country.unknown ? '' : ` ${country.name}`}`), salary, w, e);

    const pensionStatus = pensionApplies ? (country.unknown && !visa.pensionExcluded ? '가입 대상 (국적 미선택, 국적에 따라 제외될 수 있음)' : '가입 대상')
        : visa.pensionExcluded ? '적용 제외 (체류자격)' : '적용 제외 (국적: 사회보장협정)';
    const employmentStatus = {
        full: '가입 대상',
        reciprocal: '상호주의 확인 필요 (미충족으로 계산)',
        partial: joined ? '고용안정·직업능력개발 의무 + 실업급여 가입' : '고용안정·직업능력개발만 가입 (실업급여 미가입)',
        optional: joined ? '가입 (근로자 신청)' : '미가입 (근로자 미신청)',
        excluded: '적용 제외',
    }[visa.employment];

    const itemRow = (name, rate, worker, employer) => `
        <tr><td>${name}<span class="pr-rate">${rate}</span></td>
            ${worker === null ? '<td class="pr-na">해당없음</td>' : cell(worker)}
            ${employer === null ? '<td class="pr-na">업종 미선택</td>' : cell(employer)}
            <td class="pr-strong">${formatNumber((worker || 0) + (employer || 0))}</td></tr>`;

    document.getElementById('printArea').innerHTML = `
        ${prHeadHTML('외국인 근로자 4대보험 내역', [
            `${prDateStr(today)} 기준`,
            `${visa.code}(${visa.name})${country.unknown ? '' : ` · ${country.name}`}`,
            `업종: ${industry ? `${industry.name} · 산재 ${accidentRateText(industry)}` : '선택 안 함'}`,
            employmentMode === 'none' ? '' : `근로자수: ${EMPLOYMENT_STABILITY_RATES[sizeIdx].label}`,
            '금액 단위: 원',
        ].filter(Boolean))}

        <section class="pr-keys">
            <div class="pr-key"><div class="pr-key-label">월급여</div><div class="pr-key-value">${formatNumber(salary)}<small>원</small></div></div>
            <div class="pr-key"><div class="pr-key-label">근로자 공제 합계</div><div class="pr-key-value pr-accent">${formatNumber(w.total)}<small>원</small></div></div>
            <div class="pr-key"><div class="pr-key-label">사업주 부담 합계</div><div class="pr-key-value">${formatNumber(e.total)}<small>원</small></div></div>
        </section>

        <h2 class="pr-h2">적용 판정</h2>
        <table class="pr-table">
            <tbody>
                <tr><td>국민연금</td><td>${pensionStatus}</td></tr>
                <tr><td>고용보험${visa.employment === 'optional' ? '<span class="pr-rate">신청 시 전부</span>' : ''}</td><td>${employmentStatus}</td></tr>
            </tbody>
        </table>

        <h2 class="pr-h2">근로자 공제 내역 <span>· 근로자 월급에서 공제하는 금액</span></h2>
        <table class="pr-table">
            ${prDeductionHeadHTML()}
            <tbody>${rows.deductionRow}</tbody>
        </table>

        <h2 class="pr-h2">사업주 부담 내역 <span>· 사업주가 내는 금액</span></h2>
        <table class="pr-table">
            ${prBurdenHeadHTML(industry, stabilityRate)}
            <tbody>${rows.burdenRow}</tbody>
        </table>

        <div class="pr-keep">
        <h2 class="pr-h2">항목별 합계 <span>· 근로자 + 사업주</span></h2>
        <table class="pr-table">
            <thead><tr><th>항목</th><th>근로자 공제</th><th>사업주 부담</th><th>합계</th></tr></thead>
            <tbody>
                ${itemRow('국민연금', pensionApplies ? prPct(RATES.pension / 2 * 100) : '적용 제외', w.pension, e.pensionEmployer)}
                ${itemRow('건강보험', prPct(RATES.health / 2 * 100), w.health, e.healthEmployer)}
                ${itemRow('장기요양보험', ltcOff ? '가입제외 신청(0원)' : `건강보험료의 ${prPct(RATES.longterm * 100)}`, w.longterm, e.longtermEmployer)}
                ${itemRow('고용보험', employmentMode === 'none' ? '0원으로 계산' : employmentMode === 'stabilityOnly' ? '사업주 고용안정·직업능력개발분만' : `${prPct(RATES.employmentWorker * 100)} / ${prPct(RATES.employmentWorker * 100)}+${prPct(stabilityRate * 100)}`, w.employment, e.employmentEmployer)}
                ${itemRow('산재보험', industry ? prPct(accidentPermilleOf(industry) / 10) : '', null, e.accidentEmployer)}
                ${prSumRowsHTML([w.total, e.total, w.total + e.total], dn ? [dn.workerTotal, dn.employerTotal, dn.workerTotal + dn.employerTotal] : null, 2)}
                <tr><td class="pr-strong">4대보험 제외</td><td class="pr-strong">${formatNumber(w.netPay)}</td><td></td><td></td></tr>
            </tbody>
        </table>
        </div>

        ${prNotesHTML([
            '이 계산 결과는 참고용이며, 실제 적용 여부와 금액은 국민연금공단·근로복지공단 확인에 따라 달라질 수 있습니다.',
            '국민연금은 체류자격·국적(사회보장협정) 기준, 고용보험은 체류자격 기준으로 판정했습니다.',
            ltcOff ? '장기요양보험은 근로자가 가입제외를 신청해 0원으로 계산했습니다(건강보험은 유지). 건강보험·산재보험은 내국인과 같은 기준으로 계산했습니다.' : '건강보험·장기요양보험·산재보험은 내국인과 같은 기준으로 계산했습니다.',
            ltcOff && visa.code === 'E-8' ? 'E-8(계절근로)은 2026년 5월 12일부터 장기요양보험 가입제외를 신청할 수 있습니다.' : '',
            ...premiumLimitNotesPdf([salary]).filter(t => !(t.startsWith('국민연금') && (!pensionApplies || w.pensionExempt))),
            visa.employment === 'reciprocal' ? '체류자격 D-7·D-8·D-9는 상호주의 충족 여부를 알 수 없어 고용보험을 0원으로 계산했습니다. 충족되면 내국인과 같이 부과됩니다.' : '',
            pdfShowDurunuri ? '외국인은 국민연금 두루누리 지원 대상이 아닙니다.' : '',
            dn ? '"두루누리 적용 시"는 고용보험에만 지원금을 반영한 참고 금액이며, 실제 지원 여부는 근로복지공단 확인이 필요합니다.' : '',
            dn && dn.capped ? `월급여가 높아 고용보험 지원금은 상한액(${formatNumber(DURUNURI_CAPS.employmentWorker)}원, 사업주 고용안정·직업능력개발 ${durunuriStabilityCapText()})까지만 반영했습니다.` : '',
            '고용보험은 체류자격 외에도 65세 이후 신규 고용, 월 소정근로시간 60시간 미만 등 일반 적용제외 사유를 별도로 확인해야 합니다.',
            '표의 요율은 기본 요율이며, 각 보험료는 10원 미만을 절사했습니다.',
            prEmploymentRateNote(stabilityRate),
        ], { salaries: [salary], pension: pensionApplies && !w.pensionExempt, health: true, employment: employmentMode === 'all' && !w.employmentExempt, durunuri: !!dn, accident: !!industry })}
    `;

    showPdfPreview(`4대보험_외국인_${visa.code}_${salary}원_${dateSlug(today)}`);
}

// 체류자격 → 국적 순서로 국민연금 당연적용 여부를 판단하고, 고용보험은 체류자격만으로 판단
// (국민연금: 체류자격 자체가 제외 대상이면 국적과 무관하게 제외, 아니면 국적이 "사업장·지역 적용제외국"인지만 확인)
// 생년월·월급여까지 입력하면 그 판정대로 보험료도 이어서 계산함
let foreignerVerdict = null;  // 마지막 판정 (체류자격·국적을 바꾸면 지움). 보험료 계산은 이 판정대로 함

// 체류자격·국적을 바꾸면 이전 판정과 보험료를 지움 (옛 판정으로 계산하는 일이 없도록). 입력한 급여는 남겨 둠
function resetForeignerResult() {
    foreignerVerdict = null;
    foreignerCalc = null;
    ['foreignerResult', 'foreignerCalcAsk', 'foreignerCalcBox', 'foreignerCalcResult', 'foreignerNotes'].forEach(id => {
        const el = document.getElementById(id);
        el.style.display = 'none';
        if (id !== 'foreignerCalcBox' && id !== 'foreignerCalcAsk') el.innerHTML = '';
    });
    document.getElementById('foreignerCalcError').style.display = 'none';
}

// 1단계: 체류자격·국적으로 4대보험 적용 여부만 판정
function checkForeignerInsurance() {
    const visaIdx = document.getElementById('foreignerVisa').value;
    const countryIdx = document.getElementById('foreignerCountry').value;
    const resultBox = document.getElementById('foreignerResult');

    resetForeignerResult();

    if (visaIdx === '') {
        resultBox.style.display = 'block';
        resultBox.innerHTML = '<p class="privacy-note input-error-note">⚠️ 체류자격을 선택해주세요.</p>';
        return;
    }

    const visa = VISA_TYPES[parseInt(visaIdx, 10)];
    // 국적은 선택 사항 — 안 고르면 국민연금은 체류자격만으로 판정하고 "국적에 따라 다를 수 있음"을 안내
    const country = countryIdx === '' ? NO_COUNTRY : PENSION_COUNTRIES[parseInt(countryIdx, 10)];
    const headTag = country.unknown ? visa.code : `${visa.code} · ${country.name}`;
    const work = workScopeOf(visa);
    const WORK_WHERE = '<a href="https://www.hikorea.go.kr" target="_blank" rel="noopener noreferrer">하이코리아</a> 또는 외국인종합안내센터(<a href="tel:1345">☎1345</a>)에서 확인하세요.';
    const WORK_CHECK = (work.kind === 'none' ? '자세한 내용은 ' : '정확한 범위는 ') + WORK_WHERE;

    // 국내 취업이 안 되는 체류자격은 근로자로 신고할 대상이 아니라 4대보험 판정 자체를 보여주지 않음
    if (work.kind === 'none') {
        resultBox.style.display = 'block';
        resultBox.innerHTML = `
            <div class="fr-result-head">
                <h3 class="xp-h3">판정 결과 <span>${headTag}</span></h3>
            </div>
            <div class="fr-nowork">
                <p class="fr-nowork-title">국내 취업이 안 되는 체류자격이에요</p>
                <p>${visa.code}(${visa.name})은 국내에서 취업할 수 없어서 4대보험 판단 대상이 아니에요.</p>
                <p class="fr-work-check">${WORK_CHECK}</p>
            </div>
        `;
        return;
    }

    let excluded;
    let reason;

    if (visa.pensionExcluded) {
        excluded = true;
        reason = `체류자격 "${visa.code}(${visa.name})"은 국적과 관계없이 국민연금 당연적용 제외 대상이에요.`;
    } else if (country.exempt) {
        excluded = true;
        reason = `체류자격 "${visa.code}(${visa.name})"은 당연적용 대상이지만, 국적(${country.name})이 국민연금 사회보장협정상 "사업장·지역 적용제외국"에 해당해서 제외돼요.`;
    } else if (country.unknown) {
        excluded = false;
        reason = `체류자격 "${visa.code}(${visa.name})"은 국민연금 당연적용 대상이에요. 다만 국적이 사회보장협정상 "사업장·지역 적용제외국"(예: ${PENSION_EXEMPT_EXAMPLES})이면 제외되니, 국적을 고르면 정확히 판정해요.`;
    } else {
        excluded = false;
        reason = `체류자격 "${visa.code}(${visa.name})"과 국적(${country.name}) 모두 국민연금 당연적용 대상이에요.`;
    }

    foreignerVerdict = { visa, country, excluded };
    toggleForeignerJoinRow();

    const emp = buildForeignerEmploymentHTML(visa);
    // 제외·원하면 가입은 각 칸 안에서 바로 보이게 하고, 칸 아래에는 따로 확인이 필요한 상호주의만 짧게.
    // 자세한 설명은 접힌 칸에 둠
    const shortNotes = [];
    const pensionByCountry = !visa.pensionExcluded && country.unknown;
    if (pensionByCountry) shortNotes.push(`<b>국민연금</b>: 국적에 따라 제외될 수 있어요(예: ${PENSION_EXEMPT_EXAMPLES}). 정확히 보려면 위에서 국적도 골라 주세요.`);
    if (visa.employment === 'reciprocal') shortNotes.push('<b>고용보험</b>: 근로자 본국이 상호주의를 충족하면 가입 대상이에요.');
    // 체류자격은 대상인데 국적 기준으로 연금이 빠지는 경우만 칸 안에 짧게
    const pensionSub = excluded && !visa.pensionExcluded ? '<span class="fr-verdict-sub">국적 기준 제외</span>'
        : pensionByCountry ? '<span class="fr-verdict-sub">국적 따라 다름</span>' : '';
    const NPS_URL = 'https://www.nps.or.kr/pnsinfo/ntpsklg/getOHAF0035M0.do';

    resultBox.style.display = 'block';
    resultBox.innerHTML = `
        <div class="fr-result-head">
            <h3 class="xp-h3">판정 결과 <span>${headTag}</span></h3>
        </div>
        ${work.kind === 'permit' ? `<p class="fr-permit-note">${work.permitNote}</p>` : ''}

        <div class="fr-verdicts">
            <div class="fr-verdict">
                <span class="fr-verdict-name">국민연금${pensionSub}</span>
                ${frBadge(excluded ? 'out' : 'in', excluded ? '제외 대상' : '가입 대상')}
            </div>
            <div class="fr-verdict">
                <span class="fr-verdict-name">건강보험<span class="fr-verdict-sub">${visa.ltcOptOut ? '장기요양 제외 신청 가능' : '장기요양 포함'}</span></span>
                ${frBadge('in', '가입 대상')}
            </div>
            <div class="fr-verdict">
                <span class="fr-verdict-name">${emp.title}</span>
                ${emp.badge}
            </div>
            <div class="fr-verdict">
                <span class="fr-verdict-name">산재보험</span>
                ${frBadge('in', '가입 대상')}
            </div>
        </div>
        ${shortNotes.length ? `<div class="fr-short-notes">${shortNotes.map(t => `<p>${t}</p>`).join('')}</div>` : ''}
        <div class="fr-work">
            <p class="fr-work-label">취업 가능 범위</p>
            <p>${work.text}</p>
            ${(work.groups || (work.list ? [{ title: work.listTitle, items: work.list }] : [])).map(g =>
                `<p class="fr-work-sub">${g.title}</p><ul class="fr-work-list">${g.items.map(t => `<li>${t}</li>`).join('')}</ul>`).join('')}
            ${work.after ? `<p class="fr-work-after">${work.after}</p>` : ''}
            ${work.kind === 'free' ? '' : `<p class="fr-work-check">${work.where || WORK_CHECK}</p>`}
        </div>
    `;

    const notes = document.getElementById('foreignerNotes');
    notes.innerHTML = `
        <details class="fr-details">
            <summary>자세한 설명과 근거 자료<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg></summary>
            <div class="fr-detail-reasons"><p><b class="fr-reason-label">국민연금</b>${reason}</p><p><b class="fr-reason-label">고용보험</b>${emp.reason}</p>${visa.ltcOptOut ? `<p><b class="fr-reason-label">장기요양보험</b>${LTC_OPTOUT_TEXT}${visa.code === 'E-8' ? ' E-8(계절근로)은 2026년 5월 12일부터 가입제외가 가능해요.' : ''}</p>` : ''}</div>
            <div class="fr-details-body">
                <p>※ 고용보험은 체류자격 외에도 <b>65세 이후 신규 고용</b>, <b>월 소정근로시간 60시간 미만</b> 등 일반 적용제외 사유를 별도로 확인해야 해요.</p>
                <div class="fr-sources">
                    <p>※ 아래 자료를 바탕으로 한 참고용이에요.</p>
                    <dl>
                        <dt>국민연금</dt>
                        <dd>국민연금공단에서 제공하는 <a href="${NPS_URL}" target="_blank" rel="noopener noreferrer">[2026.3.19]기준 국가별 연금제도 자료</a>와 <a href="${NPS_URL}" target="_blank" rel="noopener noreferrer">[2024.4.1]기준 체류자격별 적용 자료</a></dd>
                        <dt>건강보험</dt>
                        <dd>「국민건강보험법」 제109조제2항 (2026.10.8. 시행)</dd>
                        ${visa.ltcOptOut ? '<dt>장기요양보험</dt><dd>「노인장기요양보험법」 제7조, 같은 법 시행령 제3조의2, 시행규칙 제1조의2 · 국민건강보험공단 「외국인 근로자 장기요양보험 가입제외 제도 안내」</dd>' : ''}
                        <dt>산재보험</dt>
                        <dd>「산업재해보상보험법」 제6조 (2026.7.1. 시행). 대통령령으로 정하는 일부 사업은 적용 제외</dd>
                        <dt>고용보험</dt>
                        <dd>「고용보험법」 제10조의2 및 같은 법 시행령에 따른 [2026.10]기준 체류자격별 적용 내용</dd>
                        <dt>취업 가능 범위</dt>
                        <dd>「출입국관리법 시행령」 제23조, 법무부 「체류민원 자격별 안내매뉴얼」(2026.11.16.) 등을 바탕으로 정리한 내용</dd>
                    </dl>
                    <p>실제 적용 여부는 국민연금공단과 관할 근로복지공단 지사에 별도로 확인해주세요.</p>
                </div>
            </div>
        </details>
    `;
    notes.style.display = 'block';
    document.getElementById('foreignerCalcAsk').style.display = 'block';
}

// D-3·E-8·E-9·H-2 장기요양보험 가입제외 — 국민건강보험공단 안내문 기준
const LTC_OPTOUT_TEXT = '체류자격이 D-3·E-8·E-9·H-2인 직장가입자는 근로자가 신청하면 장기요양보험에서 제외돼요(건강보험은 유지). 취득 신고 때 「외국인근로자 장기요양보험 가입제외 신청서」를 같이 내거나 관할 지사에 팩스·우편·방문으로 내고, 신청한 날부터 제외돼요(자격취득 신고일부터 14일 안에 내면 취득일부터). 한 번 제외되면 직장가입자인 동안 다시 가입할 수 없고(이직해도 계속 제외), 피부양자도 함께 제외돼요. 다른 체류자격으로 바뀌면 다시 가입돼요.';

// 판정을 본 뒤 보험료도 알고 싶을 때만 입력칸을 펼침
function showForeignerCalcForm() {
    document.getElementById('foreignerCalcAsk').style.display = 'none';
    document.getElementById('foreignerCalcBox').style.display = 'block';
}

// 외국인 보험료 계산의 나이 스위치 값 (결과 표 안 스위치로 바꿈)
let foreignerAge = { manual: true, pension: false, employment: false };

function setForeignerAge(input) {
    applyAgeSwitch(foreignerAge, input);
    calculateForeignerPremium();
}

// 2단계: 원할 때만 월급여를 넣어 위 판정대로 보험료 계산 (나이는 결과 표 안 스위치)
function calculateForeignerPremium() {
    if (!foreignerVerdict) return;
    const { visa, country, excluded } = foreignerVerdict;
    const errorEl = document.getElementById('foreignerCalcError');
    const resultEl = document.getElementById('foreignerCalcResult');
    const birthDate = foreignerAge;  // 결과 표 안 나이 스위치 값
    const salaryVal = parseMoney(document.getElementById('foreignerSalary').value.trim());

    if (!salaryVal || salaryVal <= 0) {
        errorEl.textContent = '⚠️ 월급여를 올바르게 입력해주세요.';
        errorEl.style.display = 'block';
        foreignerCalc = null;
        resultEl.style.display = 'none';
        resultEl.innerHTML = '';
        return;
    }
    errorEl.style.display = 'none';

    const joinedChoice = document.querySelector('input[name="foreignerJoin"]:checked');
    const joined = !!(joinedChoice && joinedChoice.value === 'yes');
    const employmentMode = foreignerEmploymentMode(visa, joined);
    const industryIdx = document.getElementById('foreignerIndustryType').value;
    // 근로자수는 선택 — 안 바꾸면 150인 미만(0.25%)
    const sizeIdx = parseInt(document.getElementById('foreignerCompanySize').value || '0', 10);
    const stabilityRate = EMPLOYMENT_STABILITY_RATES[sizeIdx].rate;
    const ltcChoice = document.querySelector('input[name="foreignerLtc"]:checked');
    const ltcOff = !!(visa.ltcOptOut && ltcChoice && ltcChoice.value === 'yes');
    const shares = computeForeignerShares(salaryVal, birthDate, industryIdx, !excluded, employmentMode, stabilityRate, ltcOff);
    foreignerCalc = {
        visa, country, joined, sizeIdx, stabilityRate, ltcOff,
        pensionApplies: !excluded, employmentMode,
        salary: salaryVal,
        industry: industryIdx === '' ? null : INDUSTRY_RATES[parseInt(industryIdx, 10)],
        w: shares.w, e: shares.e,
    };

    resultEl.innerHTML = `
        ${buildForeignerCalcHTML(salaryVal, visa, !excluded, employmentMode, shares.w, shares.e, ltcOff)}
        <div class="button-row xp-btn-row"><button class="btn-primary btn-pdf xp-pdf-btn" onclick="printForeigner()">PDF로 저장</button><button class="btn-secondary" onclick="headerRefresh()">처음부터 다시</button></div>
    `;
    resultEl.style.display = 'block';
}

// ---- 보험별 계산 ----
// 급여 + 체크한 보험만 바로 계산 (체크·급여를 바꾸면 즉시 다시 계산). 나이는 결과 아래 "나이 반영"으로만 넣음
let insCalc = null;        // 마지막 계산 결과 (PDF 저장 시 재사용)

// 보험별 계산의 나이 스위치 값 (결과 표 국민연금·고용보험 줄 안 스위치로 바꿈)
let insAge = { manual: true, pension: false, employment: false };

function setInsAge(input) {
    applyAgeSwitch(insAge, input);
    renderInsurance();
}

function insPicked() {
    return [...document.querySelectorAll('input[name="insPick"]:checked')].map(c => c.value);
}

// 고른 보험만 줄로 만듦 — worker/employer가 null이면 해당 없음(산재 근로자 몫, 업종 미선택)
function buildInsuranceRows(picks, w, e, industry, stabilityRate) {
    const rows = [];
    if (picks.includes('pension')) {
        rows.push({ name: '국민연금', rate: w.pensionExempt ? '만 60세 이상 면제' : `각 ${prPct(RATES.pension / 2 * 100)}`, worker: w.pension, employer: e.pensionEmployer });
    }
    if (picks.includes('health')) {
        rows.push({ name: '건강보험', rate: `각 ${prPct(RATES.health / 2 * 100)}`, worker: w.health, employer: e.healthEmployer });
        rows.push({ name: '장기요양보험', rate: `건강보험료의 ${prPct(RATES.longterm * 100)}`, worker: w.longterm, employer: e.longtermEmployer });
    }
    if (picks.includes('employment')) {
        rows.push({
            name: '고용보험',
            rate: w.employmentExempt ? `사업주 고용안정·직능 ${prPct(stabilityRate * 100)}만`
                : `근로자 ${prPct(RATES.employmentWorker * 100)} · 사업주 ${prPct((RATES.employmentWorker + stabilityRate) * 100)}`,
            worker: w.employment, employer: e.employmentEmployer,
        });
    }
    if (picks.includes('accident')) {
        rows.push({ name: '산재보험', rate: industry ? accidentRateText(industry) : '', worker: null, employer: e.accidentEmployer });
    }
    return rows;
}

// 나이 안내·면제 안내 (연금·고용을 골랐을 때만 의미 있음)
function insuranceAgeNotes(picks, w, pdf) {
    const end = pdf ? '습니다.' : '어요.';
    const notes = [];
    if (picks.includes('pension')) {
        if (w.pensionExempt) notes.push(`만 60세 이상으로 보고 국민연금은 0원으로 계산했${end}`);
    }
    if (picks.includes('employment')) {
        if (w.employmentExempt) notes.push(`65세 이후 입사로 보고 고용보험은 사업주 고용안정·직업능력개발분만 계산했${end}`);
    }
    return notes;
}

function renderInsurance() {
    const picks = insPicked();
    document.getElementById('insSizeRow').style.display = picks.includes('employment') ? '' : 'none';
    document.getElementById('insIndustryRow').style.display = picks.includes('accident') ? '' : 'none';

    const box = document.getElementById('insResultBox');
    const salary = parseMoney(document.getElementById('insSalary').value);
    if (!salary || salary <= 0 || picks.length === 0) {
        insCalc = null;
        box.style.display = 'none';
        return;
    }

    const industryIdx = document.getElementById('insIndustryType').value;
    const sizeIdx = parseInt(document.getElementById('insCompanySize').value || '0', 10);
    const stabilityRate = EMPLOYMENT_STABILITY_RATES[sizeIdx].rate;
    const industry = industryIdx === '' ? null : INDUSTRY_RATES[parseInt(industryIdx, 10)];
    const w = computeWorkerShare(salary, insAge);
    const e = computeEmployerShare(salary, insAge, industryIdx, stabilityRate);
    const rows = buildInsuranceRows(picks, w, e, industry, stabilityRate);
    const workerSum = rows.reduce((s, r) => s + (r.worker || 0), 0);
    const employerSum = rows.reduce((s, r) => s + (r.employer || 0), 0);
    insCalc = { salary, picks, rows, workerSum, employerSum, w, industry, sizeIdx, stabilityRate, bd: insAge };

    const n = v => formatNumber(v);
    const sub = text => text ? `<span class="fr-cell-sub">${text}</span>` : '';
    const cell = v => v === null ? '<td class="xp-off">—</td>' : `<td>${n(v)}</td>`;
    const employerCell = (r) => r.employer === null ? '<td class="xp-off">업종 미선택</td>' : `<td>${n(r.employer)}</td>`;

    const notes = [
        ...premiumLimitNotes(salary).filter(t =>
            (t.startsWith('국민연금') && picks.includes('pension') && !w.pensionExempt) ||
            (t.startsWith('건강보험') && picks.includes('health'))),
        ...insuranceAgeNotes(picks, w, false),
        picks.includes('accident') && !industry ? '산재보험은 위에서 업종을 고르면 계산돼요.' : '',
        picks.includes('accident') && industry ? '산재보험료는 고른 업종 기준 참고용 금액이에요. 실제 요율은 근로복지공단이 사업 내용을 보고 정해요.' : '',
    ].filter(Boolean);

    document.getElementById('insResult').innerHTML = `
        <h3 class="xp-h3">계산 결과 <span>(월급여 ${n(salary)}원 · 원)</span></h3>
        <table class="xp-table fr-table ins-table">
            <thead><tr><th scope="col">항목</th><th scope="col">근로자</th><th scope="col">사업주</th><th scope="col">합계</th></tr></thead>
            <tbody>
                ${rows.map(r => `<tr><td>${r.name}${sub(withJikneungTip(r.rate))}${r.name === '국민연금' ? ageSwitchHTML(60, insAge.pension, 'setInsAge') : r.name === '고용보험' ? ageSwitchHTML(65, insAge.employment, 'setInsAge') : ''}</td>${cell(r.worker)}${employerCell(r)}<td class="xp-strong">${r.employer === null && r.worker === null ? '—' : n((r.worker || 0) + (r.employer || 0))}</td></tr>`).join('')}
                ${rows.length > 1 ? `<tr class="xp-sum-row"><td>합계</td><td class="xp-sum-accent">${n(workerSum)}</td><td class="xp-sum-accent">${n(employerSum)}</td><td class="xp-sum-accent">${n(workerSum + employerSum)}</td></tr>` : ''}
            </tbody>
        </table>
        ${notes.length ? `<ul class="fr-notes">${notes.map(t => `<li><span class="fr-mark" aria-hidden="true">※</span><span>${t}</span></li>`).join('')}</ul>` : ''}`;

    box.style.display = 'block';
}

// 나이를 안 넣었을 때의 기준 — 국민연금을 골랐으면 만 60세 미만, 고용보험만이면 만 65세 미만
function insuranceBaseAgeText(picks) {
    return picks.includes('pension') ? '만 60세 미만 기준' : '만 65세 미만 기준';
}

function clearInsuranceFields() {
    document.getElementById('insSalary').value = '';
    document.querySelectorAll('input[name="insPick"]').forEach(c => { c.checked = false; });
    document.getElementById('insCompanySize').value = '0';
    document.getElementById('insIndustryType').value = '';
    insAge = { manual: true, pension: false, employment: false };
    renderInsurance();
}

function printInsurance() {
    if (!insCalc) return;
    lastPdfRender = printInsurance;
    pdfDnWorkers = null;
    const { salary, picks, rows, workerSum, employerSum, w, industry, sizeIdx, bd } = insCalc;
    const today = new Date();
    const fmt = v => formatNumber(v);
    const ageMatters = picks.includes('pension') || picks.includes('employment');

    document.getElementById('printArea').innerHTML = `
        ${prHeadHTML('보험별 보험료 내역', [
            `${prDateStr(today)} 기준`,
            ageMatters ? (ageLabel(bd) ? `${ageLabel(bd)} 기준` : insuranceBaseAgeText(picks)) : '',
            picks.includes('employment') ? `근로자수: ${EMPLOYMENT_STABILITY_RATES[sizeIdx].label}` : '',
            picks.includes('accident') ? `업종: ${industry ? `${industry.name} · 산재 ${accidentRateText(industry)}` : '선택 안 함'}` : '',
            '금액 단위: 원',
        ].filter(Boolean))}

        <section class="pr-keys">
            <div class="pr-key"><div class="pr-key-label">월급여</div><div class="pr-key-value">${fmt(salary)}<small>원</small></div></div>
            <div class="pr-key"><div class="pr-key-label">근로자 부담</div><div class="pr-key-value pr-accent">${fmt(workerSum)}<small>원</small></div></div>
            <div class="pr-key"><div class="pr-key-label">사업주 부담</div><div class="pr-key-value">${fmt(employerSum)}<small>원</small></div></div>
        </section>

        <h2 class="pr-h2">보험별 금액</h2>
        <table class="pr-table">
            <thead><tr><th>항목</th><th>근로자</th><th>사업주</th><th>합계</th></tr></thead>
            <tbody>
                ${rows.map(r => `
                <tr><td>${r.name}<span class="pr-rate">${r.rate.replace('직능', '직업능력개발')}</span></td>
                    ${r.worker === null ? '<td class="pr-na">해당없음</td>' : `<td>${fmt(r.worker)}</td>`}
                    ${r.employer === null ? '<td class="pr-na">업종 미선택</td>' : `<td>${fmt(r.employer)}</td>`}
                    <td class="pr-strong">${fmt((r.worker || 0) + (r.employer || 0))}</td></tr>`).join('')}
                ${rows.length > 1 ? `<tr class="pr-sum"><th>합계</th><td class="pr-accent">${fmt(workerSum)}</td><td class="pr-accent">${fmt(employerSum)}</td><td class="pr-accent">${fmt(workerSum + employerSum)}</td></tr>` : ''}
            </tbody>
        </table>

        ${prNotesHTML([
            '이 계산 결과는 참고용이며, 실제 보험료는 각 공단의 고지 금액에 따라 달라질 수 있습니다.',
            ...premiumLimitNotesPdf([salary]).filter(t =>
                (t.startsWith('국민연금') && picks.includes('pension') && !w.pensionExempt) ||
                (t.startsWith('건강보험') && picks.includes('health'))),
            ...insuranceAgeNotes(picks, w, true),
            picks.includes('accident') && industry ? '산재보험료는 선택한 업종 기준 참고용 금액이며, 실제 요율은 근로복지공단이 사업 내용을 보고 정합니다.' : '',
            '각 보험료는 10원 미만을 절사했습니다.',
        ], { salaries: [salary], pension: picks.includes('pension') && !w.pensionExempt, health: picks.includes('health'), employment: picks.includes('employment') && !w.employmentExempt, durunuri: false, accident: picks.includes('accident') && !!industry })}
    `;

    showPdfPreview(`보험별계산_${salary}원_${dateSlug(today)}`);
}

// 산재보험 업종 드롭다운은 페이지 로드 시 한 번만 채워두면 됨
// (스크립트 태그가 body 맨 끝에 있어 이 시점엔 이미 DOM이 준비되어 있음)
populateIndustryOptions('employerIndustryType');
['totalBillCompanySize', 'insCompanySize', 'foreignerCompanySize'].forEach(function populateCompanySize(id) {
    const select = document.getElementById(id);
    // 외국인 계산은 칸 이름(라벨)이 없어서 보기 안에 "근로자수"를 붙여 무엇을 고르는 칸인지 보이게 함
    const prefix = id === 'foreignerCompanySize' ? '근로자수: ' : '';
    EMPLOYMENT_STABILITY_RATES.forEach((item, idx) => {
        const option = document.createElement('option');
        option.value = idx;
        option.textContent = `${prefix}${item.label} — ${roundRate(item.rate * 100)}%`;
        select.appendChild(option);
    });
});
populateIndustryOptions('totalBillIndustryType');
populateIndustryOptions('foreignerIndustryType');
// 외국인 계산의 업종은 선택 사항임을 첫 보기에서 알려 줌
document.getElementById('foreignerIndustryType').options[0].textContent = '업종 (선택 · 산재보험료 계산용)';
// 첫 화면 사업주 결과의 산재 줄: 업종을 고르면 산재보험료가 계산됨
document.getElementById('employerIndustryType').options[0].textContent = '업종을 고르면 산재보험료를 계산해요';
populateIndustryOptions('insIndustryType');

// 배경 공 — 공마다 화면 안의 무작위 지점을 골라 10~16초에 걸쳐 천천히 옮겨 가고, 도착하면 다음 지점을 고름
// (움직임 줄이기를 켠 사용자는 처음 자리에 멈춰 둠)
if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    document.querySelectorAll('.blob').forEach(blob => {
        const moveBlob = () => {
            const seconds = 10 + Math.random() * 6;
            const x = 5 + Math.random() * 90;      // 화면 가로 5~95% 지점
            const y = 5 + Math.random() * 90;      // 화면 세로 5~95% 지점
            const scale = 0.9 + Math.random() * 0.25;
            blob.style.transitionDuration = `${seconds}s`;
            blob.style.transform = `translate(calc(${x}vw - 50%), calc(${y}vh - 50%)) scale(${scale})`;
            setTimeout(moveBlob, seconds * 1000);
        };
        setTimeout(moveBlob, 300);
    });
}

// 페이지 로드 시 서비스 워커 등록 (PWA)
window.addEventListener('load', () => {
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {
            // 로컬 환경에서는 등록 실패해도 무시
        });
    }
});

// ========================================
// 홈 화면에 추가 — 폰 종류·브라우저마다 방법이 달라서 단추 하나로 나눠 처리
// - 안드로이드 크롬·삼성 인터넷·엣지: 브라우저가 주는 설치 창을 바로 띄움 (beforeinstallprompt)
// - 아이폰: 바로 추가하는 기능이 없어서 공유 단추 → 홈 화면에 추가 순서를 안내
// - 카카오톡·네이버 등 앱 안 브라우저: 홈 화면 추가가 안 돼서 다른 브라우저로 열기부터
// - 이미 홈 화면 앱으로 연 경우: 단추를 숨김
// ========================================
let installPrompt = null;
const INSTALL_UA = navigator.userAgent;
const isIOSDevice = /iPhone|iPad|iPod/.test(INSTALL_UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroidDevice = /Android/.test(INSTALL_UA);
const inAppBrowser = /KAKAOTALK/i.test(INSTALL_UA) ? '카카오톡'
    : /NAVER\(inapp/i.test(INSTALL_UA) ? '네이버 앱'
    : /DaumApps/i.test(INSTALL_UA) ? '다음 앱'
    : /Instagram/i.test(INSTALL_UA) ? '인스타그램'
    : /FBAN|FBAV/i.test(INSTALL_UA) ? '페이스북'
    : /\bLine\//i.test(INSTALL_UA) ? '라인'
    : /BAND\//i.test(INSTALL_UA) ? '밴드'
    : '';

function isStandaloneApp() {
    return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

function setInstallEntry(show) {
    const el = document.getElementById('installEntry');
    if (el) el.hidden = !show;
}

setInstallEntry(!isStandaloneApp());

window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();          // 브라우저가 알아서 띄우는 배너 대신 우리 단추로
    installPrompt = e;
});

window.addEventListener('appinstalled', () => {
    installPrompt = null;
    setInstallEntry(false);
    closeInstall();
});

const SHARE_ICON = '<svg class="install-ico" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';

function openInstall() {
    const body = document.getElementById('installBody');
    const action = document.getElementById('installAction');
    action.hidden = true;
    action.onclick = null;
    const steps = list => `<ol class="install-steps">${list.map(t => `<li>${t}</li>`).join('')}</ol>`;

    if (installPrompt) {
        // 안드로이드: 크롬 창에 "설치"라고 나와서 놀랄 수 있으니 먼저 안심 안내, [홈 화면에 추가]를 누르면 크롬 창
        body.innerHTML = '<p>다음 창에 <b>"설치"</b>가 나오면 <b>"설치"</b>를 선택해 주세요.</p>'
            + '<p class="install-sub">바로가기 아이콘만 설치됩니다.</p>';
        action.textContent = '홈 화면에 추가';
        action.onclick = () => {
            const p = installPrompt;
            installPrompt = null;     // 한 번만 쓸 수 있음
            closeInstall();
            if (!p) return;
            p.prompt();
            p.userChoice.then(r => { if (r.outcome === 'accepted') setInstallEntry(false); }).catch(() => {});
        };
        action.hidden = false;
    } else if (inAppBrowser) {
        const browser = isIOSDevice ? 'Safari' : 'Chrome 같은 브라우저';
        body.innerHTML = `<p>${inAppBrowser} 안에서는 홈 화면에 추가할 수 없어요. ${browser}에서 열어 주세요.</p>`
            + steps(isIOSDevice
                ? ['오른쪽 아래나 위의 <b>···</b> 또는 <b>공유</b> 단추를 눌러요.', '<b>Safari로 열기</b>(또는 <b>다른 브라우저로 열기</b>)를 눌러요.', 'Safari에서 이 단추를 다시 눌러요.']
                : ['오른쪽 위의 <b>⋮</b> 단추를 눌러요.', '<b>다른 브라우저로 열기</b>를 눌러요.', '열린 브라우저에서 이 단추를 다시 눌러요.']);
        // 카카오톡은 바깥 브라우저로 바로 여는 주소가 있음, 안드로이드는 크롬으로 여는 주소가 있음
        const here = location.href.split('#')[0];
        let open = '';
        if (inAppBrowser === '카카오톡') open = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(here);
        else if (isAndroidDevice) open = 'intent://' + here.replace(/^https?:\/\//, '') + '#Intent;scheme=https;package=com.android.chrome;end';
        if (open) {
            action.textContent = isIOSDevice ? 'Safari로 열기' : '브라우저로 열기';
            action.onclick = () => { location.href = open; };
            action.hidden = false;
        }
    } else if (isIOSDevice) {
        body.innerHTML = steps([
            `화면 아래(크롬은 주소창 오른쪽)의 <b>공유</b> 단추 ${SHARE_ICON}를 눌러요.<span class="install-sub">공유 단추가 안 보이면 <b>···</b> 단추를 먼저 눌러요.</span>`,
            '목록을 위로 올려 <b>홈 화면에 추가</b>를 눌러요.',
            '오른쪽 위 <b>추가</b>를 누르면 끝이에요.'
        ]);
    } else {
        body.innerHTML = steps([
            '브라우저 오른쪽 위(또는 아래)의 <b>⋮</b> 또는 <b>≡</b> 메뉴를 눌러요.',
            '<b>홈 화면에 추가</b> 또는 <b>앱 설치</b>를 눌러요.'
        ]) + '<p class="install-sub">이미 추가했다면 홈 화면의 <b>4대보험</b> 아이콘으로 열면 돼요.</p>';
    }
    document.getElementById('installSheet').hidden = false;
}

// 오른쪽 아래 작은 상담 단추 (폰에서만) — 누르면 전화·문자가 펼쳐지고, 바깥을 누르면 닫힘
function toggleFab(force) {
    const menu = document.getElementById('fabMenu');
    const btn = document.getElementById('fabBtn');
    if (!menu || !btn) return;
    const open = typeof force === 'boolean' ? force : menu.hidden;
    menu.hidden = !open;
    btn.setAttribute('aria-expanded', open);
    btn.classList.toggle('open', open);
}

// PC에서는 전화·문자·이메일 연결이 안 되거나 엉뚱한 앱(크롬 새 창 등)이 열림 → 누르면 번호·주소를 복사만 함 (2026-12-22)
document.addEventListener('click', e => {
    const item = e.target.closest('.fab-item');
    if (!item || isIOSDevice || isAndroidDevice || /Mobi/i.test(navigator.userAgent)) return;
    e.preventDefault();
    const num = item.querySelector('.fab-num');
    if (!num) return;
    const text = num.dataset.v || num.textContent;
    num.dataset.v = text;
    const done = () => {
        num.textContent = '복사했어요';
        clearTimeout(num._t);
        num._t = setTimeout(() => { num.textContent = text; }, 1500);
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, done);
    else {
        const ta = document.createElement('textarea');
        ta.value = text; document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); } catch (err) { /* 복사 안 되면 번호만 보임 */ }
        ta.remove(); done();
    }
});

document.addEventListener('click', e => {
    const menu = document.getElementById('fabMenu');
    if (menu && !menu.hidden && !e.target.closest('.fab')) toggleFab(false);
});

function closeInstall() {
    const sheet = document.getElementById('installSheet');
    if (sheet) sheet.hidden = true;
}

// ========================================
// 기준 연도 고르기 — 각 계산의 입력 칸 안 (첫 화면·보험별·총 부과·외국인 보험료)
// 한 곳에서 바꾸면 다른 칸·결과 제목도 모두 같은 연도로 맞춰 움직임
// ========================================
const YEAR_SELECT_IDS = ['mainYear', 'insYear', 'totalBillYear', 'foreignerYear'];

function syncYearUI() {
    YEAR_SELECT_IDS.forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.value = String(rateYear);
        el.classList.toggle('other', rateYear !== THIS_YEAR);  // 올해가 아니면 파랗게 — 다른 연도로 계산 중임을 알아보게
    });
    // 결과 제목 앞 "2026년 기준 · " — 결과만 캡처하거나 PDF로 저장해도 어느 연도인지 보이게
    document.querySelectorAll('.year-tag').forEach(el => {
        el.textContent = `${rateYear}년 기준 · `;
    });
    // 첫 화면 결과 오른쪽 위 배지 "2026년 기준"
    document.querySelectorAll('.year-badge').forEach(el => {
        el.textContent = `${rateYear}년 기준`;
    });
}

// 연도를 바꾸면 지금 나와 있는 결과를 그 연도로 다시 계산
function changeRateYear(value) {
    setRateYear(parseInt(value, 10));
    syncYearUI();
    const shown = id => { const el = document.getElementById(id); return el && el.style.display !== 'none'; };
    if (empCalc) calculateMain();
    if (shown('totalBillResult')) calculateTotalBill();
    if (shown('foreignerCalcResult')) calculateForeignerPremium();
    renderInsurance();
}

YEAR_SELECT_IDS.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = RATE_YEARS.map(y => `<option value="${y}">${y}년</option>`).join('');
});
syncYearUI();

// 머리줄: 폰 계산 화면에서 아래로 내리면 숨기고, 위로 올리면 다시 보임 (첫 화면·PC는 항상 보임)
(function () {
    const bar = document.querySelector('.app-bar');
    if (!bar) return;
    let lastY = window.scrollY;
    window.addEventListener('scroll', () => {
        const y = window.scrollY;
        const home = !document.body.dataset.step || document.body.dataset.step === 'step2';
        if (home || y < 80 || window.innerWidth >= 900 || bar.contains(document.activeElement)) {
            bar.classList.remove('bar-hidden');
            lastY = y;
            return;
        }
        if (y > lastY + 8) { bar.classList.add('bar-hidden'); lastY = y; }
        else if (y < lastY - 8) { bar.classList.remove('bar-hidden'); lastY = y; }
    }, { passive: true });
})();

// ========================================
// 신고 요청 — 정해진 양식에 채워서 사무실로 보냄 (2026-12-16)
// 서버로 보내지 않음: 폰은 문자 앱에 내용을 채워 열고, PC는 QR(폰 카메라로 찍으면 문자 앱이 열림),
// 카톡은 복사해서 붙여넣기. 사업장명만 최근 목록으로 이 브라우저에 기억해 둠(자동 완성용)
// 필수 칸 없음 (2026-12-16 사용자 결정): 모르는 칸 하나 때문에 못 보내고 잊어버리지 않게, 아는 것만 채워도 보냄.
// 빈 칸은 보내는 글에서 빠짐. rpNeed는 다시 필수를 둘 때를 위해 남겨 둔 자리 (지금은 아무것도 막지 않음)
// ========================================
const RP_TO = '01052840091';
const RP_TITLES = { acq: '취득 (입사)', loss: '상실 (퇴사)', cert: '이직확인서', pay: '보수 변경', leave: '휴직 · 복직' };
const RP_BIZ_KEY = 'rpRecentBiz';
const RP_CERT_REASONS = ['계약 만료', '권고사직', '기타'];   // 상실에서 "이직확인서도 요청"이 보이는 퇴사 사유
let rpType = '';             // '' = 신고 목록
let rpLeaveMode = 'leave';   // 휴직 · 복직 안: leave(휴직) / extend(휴직연장) / return(복직)
let rpCertVals = {};         // 이직확인서 달별 급여 — 'YYYY-MM' → 입력값 (마지막 근무일을 바꿔도 겹치는 달은 유지)
let rpCertRowsKey = null;

const rpEl = id => document.getElementById(id);
const rpVal = id => rpEl(id).value.trim();
const rpRadio = name => { const c = document.querySelector(`input[name="${name}"]:checked`); return c ? c.value : ''; };
const rpIsPhone = () => isIOSDevice || isAndroidDevice || /Mobi/i.test(navigator.userAgent);

function rpEnter() {
    const visa = rpEl('rpAcqVisa');
    if (visa.options.length === 0) {
        fillSelectOptions(visa, '선택', VISA_TYPES, v => `${v.code} (${v.name})`);
    }
    const yr = rpEl('rpPayYear');
    if (yr.options.length === 0) {
        for (let y = THIS_YEAR - 1; y <= THIS_YEAR + 1; y++) yr.add(new Option(`${y}년`, y));
        yr.value = THIS_YEAR;
        const mo = rpEl('rpPayMonth');
        mo.add(new Option('월', ''));
        for (let m = 1; m <= 12; m++) mo.add(new Option(`${m}월`, m));
    }
    rpEl('rpSmsBtn').textContent = rpIsPhone() ? '문자로 보내기' : '폰으로 문자 보내기 (QR)';
    rpFillBizList();
    rpShow();
}

function rpShow() {
    const form = rpEl('rpForm');
    form.dataset.type = rpType;
    rpToggleMenu(false);
    if (!rpType) return;
    rpEl('rpMenuTitle').textContent = RP_TITLES[rpType];
    rpEl('rpMenu').querySelectorAll('button').forEach(b => b.classList.toggle('current', b.dataset.type === rpType));
    const key = rpType === 'leave' ? `leave-${rpLeaveMode}` : rpType;
    form.querySelectorAll('.rp-sec').forEach(sec => { sec.hidden = sec.dataset.for !== key; });
    rpEl('rpLeaveSwitch').hidden = rpType !== 'leave';
    rpEl('rpLeaveSwitch').querySelectorAll('.calc-switch-btn').forEach(b => {
        const on = b.dataset.mode === rpLeaveMode;
        b.classList.toggle('current', on);
        b.setAttribute('aria-pressed', on);
    });
    rpRefresh();
}

function rpOpen(type) {
    rpType = type;
    rpMsg('', '');
    rpShow();
    const top = rpEl('rpForm').getBoundingClientRect().top + window.scrollY - 12;
    if (window.scrollY > top) window.scrollTo(0, top);
}

function rpShowList() {
    rpType = '';
    rpMsg('', '');
    rpShow();
}

function rpSetLeaveMode(mode) {
    rpLeaveMode = mode;
    rpMsg('', '');
    rpShow();
}

function rpToggleMenu(force) {
    const menu = rpEl('rpMenu');
    const open = typeof force === 'boolean' ? force : menu.hidden;
    menu.hidden = !open;
    rpEl('rpMenuBtn').setAttribute('aria-expanded', open);
}

document.addEventListener('click', e => {
    if (!e.target.closest('.rp-top')) rpToggleMenu(false);
});

// 상실에서 "이직확인서도 요청"을 켜 둔 상태 = 이직확인서를 상실과 함께 보냄
const rpLinked = () => rpEl('rpLossCert').checked;

// 입력할 때마다: 체크·고른 값에 따라 칸을 보이거나 숨김
function rpRefresh() {
    // 취득
    const foreign = rpEl('rpAcqForeign').checked;
    rpEl('rpAcqContractRow').hidden = !rpEl('rpAcqContract').checked;
    rpEl('rpAcqForeignRow').hidden = !foreign;
    rpEl('rpRrnLabel').textContent = foreign ? '외국인등록번호' : '주민번호';
    rpEl('rpAcqDepNote').hidden = !rpEl('rpAcqDep').checked;

    // 상실
    const lossReason = rpRadio('rpLossReason');
    rpEl('rpLossEtc').hidden = lossReason !== '기타';
    const certOk = RP_CERT_REASONS.includes(lossReason);
    rpEl('rpLossCertRow').hidden = !certOk;
    if (!certOk) rpEl('rpLossCert').checked = false;
    const ly = rpVal('rpLossDate').slice(0, 4);
    rpEl('rpLossYearThis').textContent = ly ? `(${ly}년)` : '';
    rpEl('rpLossYearPrev').textContent = ly ? `(${ly - 1}년)` : '';

    // 이직확인서 — 상실과 함께면 성명·마지막 근무일은 상실 것을 씀
    const linked = rpLinked();
    rpEl('rpLinked').hidden = !(rpType === 'cert' && linked);
    rpEl('rpLinkedText').innerHTML = `<b>${rpEsc(rpVal('rpName') || '이 직원')}</b> 상실신고와 함께 보내요`;
    rpEl('rpCertDateRow').hidden = linked;
    rpBuildCertMonths(linked ? rpVal('rpLossDate') : rpVal('rpCertDate'));

    // 보수 변경 — 국민연금은 변경월 다음 달부터
    const pension = !!document.querySelector('input[name="rpPayIns"][value="국민연금"]:checked');
    const note = rpEl('rpPayNote');
    note.hidden = !pension;
    if (pension) {
        const y = parseInt(rpEl('rpPayYear').value, 10), m = parseInt(rpEl('rpPayMonth').value, 10);
        note.textContent = m
            ? `※ 국민연금 규정에 따라 ${m === 12 ? y + 1 : y}년 ${m === 12 ? 1 : m + 1}월부터 적용`
            : '※ 국민연금 규정에 따라 변경월 다음 달부터 적용';
    }

    // 휴직 — 사유에 맞는 기간 칸
    const lr = rpRadio('rpLeaveReason');
    rpEl('rpLeaveEtc').hidden = lr !== '기타';
    rpEl('rpPerMat').hidden = !(lr === '출산전후휴가' || lr === '출산전후휴가 + 육아휴직');
    rpEl('rpPerChild').hidden = !(lr === '육아휴직' || lr === '출산전후휴가 + 육아휴직');
    rpEl('rpPerLeave').hidden = !['질병', '산재', '기타'].includes(lr);
    rpEl('rpChildInfo').hidden = lr !== '육아휴직';
    rpEl('rpBothNote').hidden = lr !== '출산전후휴가 + 육아휴직';

    // 복직
    rpEl('rpRetAmtRow').hidden = rpRadio('rpRetPay') !== 'diff';
}

// 이직확인서 달별 칸: 마지막 근무일 다음 날(이직일)에서 거꾸로 3개월. 예) 12/15 → 9/16 ~ 12/15
function rpCertMonthList(dateStr) {
    const mt = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr || '');
    if (!mt) return [];
    const ly = +mt[1], lm = +mt[2] - 1, ld = +mt[3];
    const leave = new Date(ly, lm, ld + 1);
    const base = new Date(leave.getFullYear(), leave.getMonth() - 3, 1);
    const dim = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
    const start = leave.getDate() <= dim
        ? new Date(base.getFullYear(), base.getMonth(), leave.getDate())
        : new Date(base.getFullYear(), base.getMonth() + 1, 1);
    const lastDim = new Date(ly, lm + 1, 0).getDate();
    const rows = [];
    let y = start.getFullYear(), m = start.getMonth();
    while (y < ly || (y === ly && m <= lm)) {
        const first = rows.length === 0, last = y === ly && m === lm;
        let label = (y !== ly ? `${y}년 ` : '') + `${m + 1}월`;
        if (first && start.getDate() !== 1) label += ` (${start.getDate()}일부터)`;
        if (last && ld !== lastDim) label += ` (${ld}일까지)`;
        rows.push({ key: `${y}-${String(m + 1).padStart(2, '0')}`, label });
        if (++m > 11) { m = 0; y++; }
    }
    return rows;
}

function rpBuildCertMonths(dateStr) {
    const rows = rpCertMonthList(dateStr);
    const key = rows.map(r => r.key + r.label).join('|');
    if (key === rpCertRowsKey) return;
    rpCertRowsKey = key;
    rpEl('rpCertMonthsHint').hidden = rows.length > 0;
    rpEl('rpCertMonths').innerHTML = rows.map(r => `
        <div class="rp-month">
            <span class="rp-month-label">${r.label}</span>
            <div class="rp-unit"><input type="text" class="xp-input rp-money" autocomplete="off" data-key="${r.key}" aria-label="${r.label} 급여" value="${rpEsc(rpCertVals[r.key] || '')}"><span>원</span></div>
        </div>`).join('');
}

function rpEsc(t) {
    return String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

// 신고 요청 급여 칸: 숫자만 적는 동안은 3자리 쉼표를 찍고, 글자("240만원")가 섞이면 그대로 둠
document.addEventListener('input', e => {
    const el = e.target;
    if (!el.classList || !el.classList.contains('rp-money')) return;
    if (!/^[\d,]*$/.test(el.value)) return;
    const caret = el.selectionStart ?? el.value.length;
    const before = el.value.slice(0, caret).replace(/[^0-9]/g, '').length;
    const digits = el.value.replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '').slice(0, 12);
    const formatted = digits ? formatNumber(digits) : '';
    if (formatted === el.value) return;
    el.value = formatted;
    let pos = 0;
    for (let seen = 0; pos < formatted.length && seen < before; pos++) if (/\d/.test(formatted[pos])) seen++;
    el.setSelectionRange(pos, pos);
});

// 주민번호 칸: 숫자만, 앞 6자리 뒤에 - 자동
document.addEventListener('input', e => {
    const el = e.target;
    if (el.id === 'rpRrn') {
        const d = el.value.replace(/[^0-9]/g, '').slice(0, 13);
        el.value = d.length > 6 ? `${d.slice(0, 6)}-${d.slice(6)}` : d;
    }
    if (el.dataset && el.dataset.key && el.closest('#rpCertMonths')) rpCertVals[el.dataset.key] = el.value;
});

['input', 'change'].forEach(ev => document.addEventListener(ev, e => {
    if (!e.target.closest || !e.target.closest('#rpForm')) return;
    e.target.classList.remove('rp-invalid');
    const box = e.target.closest('.rp-field');
    if (box) box.classList.remove('rp-invalid');
    rpEl('rpDone').hidden = true;
    if (!rpEl('rpForm').querySelector('.rp-invalid')) rpEl('rpError').hidden = true;   // 빈 칸을 다 채우면 경고 문구도 숨김
    rpRefresh();
    // 상실에서 "이직확인서도 요청"을 켜면 이직확인서 양식으로 넘어감
    if (ev === 'change' && e.target.id === 'rpLossCert' && e.target.checked) rpOpen('cert');
}));

// ---------- 보낼 글 만들기 ----------
// 급여 칸은 "240만원"처럼 글자로 적어도 됨: 숫자(쉼표)만 있으면 "2,400,000원", 아니면 적은 그대로
const rpMoneyText = v => {
    v = String(v).trim();
    if (!v) return '';
    if (/^[\d,]+$/.test(v)) { const n = parseMoney(v); return n ? `${formatNumber(n)}원` : ''; }
    return v;
};
const rpRange = (a, b) => (a || b) ? `${a || '(시작일)'} ~ ${b || '(종료일)'}` : '';

function rpLines(title) {
    const lines = [title];
    lines.add = (label, value) => { if (value) lines.push(label ? `${label}: ${value}` : value); return lines; };
    return lines;
}

function rpCommon(L) {
    return L.add('사업장', rpVal('rpBiz')).add('성명', rpVal('rpName'));
}

function rpNeed() { /* 필수 칸 없음 */ }

function rpCertText(errs, standalone) {
    const L = rpLines('[이직확인서 요청]');
    if (standalone) {
        rpCommon(L);
        L.add('마지막 근무일', rpVal('rpCertDate'));
    }
    const h = rpVal('rpCertHours');
    L.add('1일 근로시간', h ? `${h}시간` : '');
    const months = rpCertMonthList(standalone ? rpVal('rpCertDate') : rpVal('rpLossDate'))
        .map(r => ({ r, v: rpMoneyText(rpCertVals[r.key] || '') })).filter(x => x.v);
    if (months.length) {
        L.push('달별 급여(세전)');
        months.forEach(x => L.push(`- ${x.r.label}: ${x.v}`));
    }
    L.add('메모', rpVal('rpCertMemo'));
    return L.join('\n');
}

function rpLossText(errs) {
    const L = rpLines('[4대보험 상실신고 요청]');
    rpCommon(L);
    const date = rpVal('rpLossDate'), reason = rpRadio('rpLossReason');
    rpNeed(errs, date, rpEl('rpLossDate'), '마지막 근무일', 'loss');
    rpNeed(errs, reason, rpEl('rpLossReasonBox'), '퇴사 사유', 'loss');
    L.add('마지막 근무일', date);
    L.add('퇴사 사유', reason === '기타' && rpVal('rpLossEtc') ? `기타 (${rpVal('rpLossEtc')})` : reason);
    const y = date.slice(0, 4);
    L.add(y ? `${y}년 총 보수` : '퇴사년 총 보수', rpMoneyText(rpVal('rpLossPayThis')));
    L.add(y ? `${y - 1}년 총 보수` : '퇴사 전년 총 보수', rpMoneyText(rpVal('rpLossPayPrev')));
    if (rpLinked()) L.add('', '이직확인서도 요청');
    L.add('메모', rpVal('rpLossMemo'));
    let text = L.join('\n');
    if (rpLinked()) text += '\n\n' + rpCertText(errs, false);
    return text;
}

function rpBuild() {
    const errs = [];
    rpNeed(errs, rpVal('rpBiz'), rpEl('rpBiz'), '사업장명');
    rpNeed(errs, rpVal('rpName'), rpEl('rpName'), '성명');
    let text = '';

    if (rpType === 'acq') {
        const foreign = rpEl('rpAcqForeign').checked;
        const rrnLabel = foreign ? '외국인등록번호' : '주민번호';
        const rrn = rpVal('rpRrn'), date = rpVal('rpAcqDate'), pay = rpMoneyText(rpVal('rpAcqPay'));
        rpNeed(errs, rrn, rpEl('rpRrn'), rrnLabel);
        rpNeed(errs, date, rpEl('rpAcqDate'), '입사일');
        rpNeed(errs, pay, rpEl('rpAcqPay'), '월 급여');
        const L = rpLines('[4대보험 취득신고 요청]');
        rpCommon(L).add(rrnLabel, rrn).add('입사일', date).add('월 급여(세전)', pay);
        if (rpEl('rpAcqContract').checked) L.add('계약직', rpVal('rpAcqEnd') ? `종료일 ${rpVal('rpAcqEnd')}` : '예');
        if (foreign) {
            const v = rpEl('rpAcqVisa').value;
            const visa = v === '' ? '' : `${VISA_TYPES[+v].code}(${VISA_TYPES[+v].name})`;
            L.add('외국인', [rpVal('rpAcqNation') && `국적 ${rpVal('rpAcqNation')}`, visa && `체류자격 ${visa}`].filter(Boolean).join(', ') || '예');
        }
        if (rpEl('rpAcqDep').checked) L.add('건강보험 피부양자 등록', '있음');
        L.add('메모', rpVal('rpAcqMemo'));
        text = L.join('\n');
    } else if (rpType === 'loss' || (rpType === 'cert' && rpLinked())) {
        text = rpLossText(errs);
    } else if (rpType === 'cert') {
        text = rpCertText(errs, true);
    } else if (rpType === 'pay') {
        const y = rpEl('rpPayYear').value, m = rpEl('rpPayMonth').value, amt = rpMoneyText(rpVal('rpPayAmt'));
        rpNeed(errs, m, rpEl('rpPayYm'), '변경월');
        rpNeed(errs, amt, rpEl('rpPayAmt'), '변경 후 보수');
        const ins = [...document.querySelectorAll('input[name="rpPayIns"]:checked')].map(c => c.value).join(', ');
        const L = rpLines('[보수 변경 신고 요청]');
        rpCommon(L).add('변경월', m ? `${y}년 ${m}월` : '').add('변경 후 보수', amt).add('변경할 보험', ins).add('메모', rpVal('rpPayMemo'));
        text = L.join('\n');
    } else if (rpType === 'leave' && rpLeaveMode === 'leave') {
        const lr = rpRadio('rpLeaveReason');
        rpNeed(errs, lr, rpEl('rpLeaveReasonBox'), '휴직 사유');
        const L = rpLines('[휴직 신고 요청]');
        rpCommon(L).add('휴직 사유', lr === '기타' && rpVal('rpLeaveEtc') ? `기타 (${rpVal('rpLeaveEtc')})` : lr);
        if (!rpEl('rpPerMat').hidden) L.add('출산전후휴가', rpRange(rpVal('rpMatStart'), rpVal('rpMatEnd')));
        if (!rpEl('rpPerChild').hidden) L.add('육아휴직', rpRange(rpVal('rpChildStart'), rpVal('rpChildEnd')));
        if (!rpEl('rpPerLeave').hidden) L.add('휴직 기간', rpRange(rpVal('rpLeaveStart'), rpVal('rpLeaveEnd')));
        if (lr === '육아휴직') {
            rpNeed(errs, rpVal('rpKidBirth'), rpEl('rpKidBirth'), '아이 생일');
            rpNeed(errs, rpRadio('rpKidSex'), rpEl('rpKidSexBox'), '아이 성별');
            L.add('아이 생일', rpVal('rpKidBirth')).add('아이 성별', rpRadio('rpKidSex'));
        }
        L.add('메모', rpVal('rpLeaveMemo'));
        text = L.join('\n');
    } else if (rpType === 'leave' && rpLeaveMode === 'extend') {
        rpNeed(errs, rpVal('rpExtEnd'), rpEl('rpExtEnd'), '연장 종료일');
        text = rpCommon(rpLines('[휴직연장 신고 요청]')).add('연장 종료일', rpVal('rpExtEnd')).join('\n');
    } else if (rpType === 'leave' && rpLeaveMode === 'return') {
        const pay = rpRadio('rpRetPay'), amt = rpMoneyText(rpVal('rpRetAmt'));
        rpNeed(errs, rpVal('rpRetDate'), rpEl('rpRetDate'), '복직일');
        rpNeed(errs, pay, rpEl('rpRetPayBox'), '복직 후 급여');
        if (pay === 'diff') rpNeed(errs, amt, rpEl('rpRetAmt'), '바뀐 급여');
        const L = rpLines('[복직 신고 요청]');
        rpCommon(L).add('복직일', rpVal('rpRetDate'))
            .add('복직 후 급여', pay === 'same' ? '이전과 같음' : amt)
            .add('휴직기간 동안 지급받은 금품', rpVal('rpRetGoods'));
        if (rpEl('rpRetQuit').checked) L.add('', '복직 후 바로 퇴사');
        L.add('메모', rpVal('rpRetMemo'));
        text = L.join('\n');
    }
    return { errs, text };
}

function rpMsg(err, done) {
    rpEl('rpError').hidden = !err;
    rpEl('rpError').textContent = err;
    rpEl('rpDone').hidden = !done;
    rpEl('rpDone').textContent = done;
}

function rpSend(kind) {
    rpEl('rpForm').querySelectorAll('.rp-invalid').forEach(el => el.classList.remove('rp-invalid'));
    const { errs, text } = rpBuild();
    if (errs.length) {
        // 상실과 함께 보내는 이직확인서에서 상실 칸이 비었으면 상실 양식으로 옮겨서 보여줌
        if (errs.some(x => x.type === 'loss') && rpType === 'cert') rpOpen('loss');
        errs.forEach(x => x.el.classList.add('rp-invalid'));
        rpMsg(`${errs.map(x => x.label).join(', ')}을(를) 입력해 주세요.`, '');
        const first = errs[0].el;
        first.scrollIntoView({ block: 'center', behavior: 'smooth' });
        if (first.focus && first.tagName === 'INPUT') first.focus({ preventScroll: true });
        return;
    }
    rpRememberBiz(rpVal('rpBiz'));
    if (kind === 'copy') {
        rpCopy(text).then(
            () => rpMsg('', '복사했어요. 카카오톡 대화방에 붙여넣기 해 주세요.'),
            () => rpMsg('복사하지 못했어요. 다시 눌러 주세요.', ''));
        return;
    }
    if (rpIsPhone()) {
        rpMsg('', '');
        window.location.href = `sms:${RP_TO}${isIOSDevice ? '&' : '?'}body=${encodeURIComponent(text)}`;
    } else {
        rpShowQr(text);
    }
}

function rpCopy(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise((resolve, reject) => {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;top:-1000px;opacity:0;';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        ok ? resolve() : reject();
    });
}

// PC: QR(SMSTO 형식) — 폰 기본 카메라로 찍으면 문자 앱이 열리고 받는 번호·내용이 채워짐
function rpShowQr(text) {
    loadScriptOnce('lib/qrcode.js').then(() => {
        let svg = '';
        try {
            const qr = qrcode(0, 'L');
            qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
            qr.addData(`SMSTO:${RP_TO}:${text}`, 'Byte');
            qr.make();
            svg = qr.createSvgTag(4, 4);
        } catch (err) {
            rpMsg('내용이 너무 길어서 QR로 만들 수 없어요. 복사하기를 써 주세요.', '');
            return;
        }
        rpEl('rpQrBox').innerHTML = svg;
        rpEl('rpQrSheet').hidden = false;
    }, () => rpMsg('QR을 만들지 못했어요. 복사하기를 써 주세요.', ''));
}

function rpCloseQr() {
    rpEl('rpQrSheet').hidden = true;
}

// ---------- 사업장명 최근 목록 (이 브라우저에만, 최근 10곳) ----------
function rpRecentBiz() {
    try { return JSON.parse(localStorage.getItem(RP_BIZ_KEY)) || []; } catch (e) { return []; }
}

function rpRememberBiz(name) {
    if (!name) return;
    const list = [name, ...rpRecentBiz().filter(n => n !== name)].slice(0, 10);
    try { localStorage.setItem(RP_BIZ_KEY, JSON.stringify(list)); } catch (e) { /* 저장 못 해도 보내기는 됨 */ }
    rpFillBizList();
}

function rpFillBizList() {
    rpEl('rpBizList').innerHTML = rpRecentBiz().map(n => `<option value="${rpEsc(n)}">`).join('');
}

// ---------- 지우기 ----------
// 새로 쓰기: 지금 신고 종류는 그대로, 사업장명만 남기고 비움 (같은 사업장의 다른 직원 신고를 이어서 쓰기 좋게)
function rpNewForm() {
    const biz = rpEl('rpBiz').value;
    rpClearAll(true);
    rpEl('rpBiz').value = biz;
    rpShow();
}

function rpClearAll(keepType) {
    const form = rpEl('rpForm');
    if (!form) return;
    form.querySelectorAll('input, textarea').forEach(el => {
        if (el.type === 'checkbox' || el.type === 'radio') el.checked = false;
        else el.value = '';
        el.classList.remove('rp-invalid');
    });
    form.querySelectorAll('.rp-invalid').forEach(el => el.classList.remove('rp-invalid'));
    rpEl('rpAcqVisa').value = '';
    rpEl('rpPayMonth').value = '';
    if (rpEl('rpPayYear').options.length) rpEl('rpPayYear').value = THIS_YEAR;
    rpCertVals = {};
    rpCertRowsKey = null;
    if (!keepType) { rpType = ''; rpLeaveMode = 'leave'; }
    rpMsg('', '');
    rpRefresh();
}

// 공지 한 줄: 닫으면 그 공지(data-id)는 이 브라우저에서 다시 안 보임
function closeNotice() {
    const bar = document.getElementById('noticeBar');
    if (!bar) return;
    try { localStorage.setItem('noticeClosed', bar.dataset.id); } catch (e) {}
    bar.hidden = true;
}
document.addEventListener('DOMContentLoaded', () => {
    const bar = document.getElementById('noticeBar');
    if (!bar) return;
    let closed = '';
    try { closed = localStorage.getItem('noticeClosed') || ''; } catch (e) {}
    bar.hidden = closed === bar.dataset.id;
});
