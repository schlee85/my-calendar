function sameDate(a, b) {
	return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function parseDate(str) {
	const [y, m, d] = str.split('-').map(Number);
	return new Date(y, m - 1, d);
}

function dateKey(date) {
	const y = date.getFullYear();
	const m = String(date.getMonth() + 1).padStart(2, '0');
	const d = String(date.getDate()).padStart(2, '0');
	return `${y}-${m}-${d}`;
}

const MEMBERS = CALENDAR_DATA.members;
const schedule = CALENDAR_DATA.schedule
	.map((ev) => ({
		memberIndex: MEMBERS.findIndex((m) => m.name === ev.member),
		title: ev.title,
		start: parseDate(ev.start),
		end: parseDate(ev.end),
	}))
	.sort((a, b) => a.start - b.start);

const _now = new Date();
const today = new Date(_now.getTime() + (_now.getTimezoneOffset() + 9 * 60) * 60000);
let viewYear = today.getFullYear();
let viewMonth = today.getMonth(); // 0-indexed
let selectedDate = new Date(viewYear, viewMonth, today.getDate());

const monthLabel = document.getElementById('monthLabel');
const grid = document.getElementById('grid');
const legend = document.getElementById('legend');
const eventList = document.getElementById('eventList');
const selectedLabel = document.getElementById('selectedLabel');
const weekSummary = document.getElementById('weekSummary');
const memoSection = document.getElementById('memoSection');
const memoLabel_el = document.getElementById('memoLabel');
const memoList = document.getElementById('memoList');
const memoSchedule = MEMO_DATA.map((m) => ({
	text: m.text,
	start: parseDate(m.start),
	end: parseDate(m.end),
}));

function memosForDate(dateObj) {
	return memoSchedule.filter((m) => dateObj >= m.start && dateObj <= m.end);
}

// 평일 = 월~금 중 공휴일이 아닌 날
function isWeekday(d) {
	const dow = d.getDay();
	return dow !== 0 && dow !== 6 && !KR_HOLIDAYS[dateKey(d)];
}

// 평일(주말·공휴일 제외)만 세어 (n/전체) 형식으로 표시. 주말·공휴일 날짜는 일차 없이 문구만 표시
function weekdayCount(from, to) {
	let n = 0;
	for (let d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) {
		if (isWeekday(d)) n++;
	}
	return n;
}

function memoLabel(m, dateObj) {
	const totalDays = weekdayCount(m.start, m.end);
	if (totalDays <= 1 || !isWeekday(dateObj)) return m.text;
	const dayNum = weekdayCount(m.start, dateObj);
	return `${m.text} (${dayNum}/${totalDays})`;
}

function renderLegend() {
	legend.innerHTML = '';
	MEMBERS.filter((member) => member.name !== '미정').forEach((member) => {
		const item = document.createElement('div');
		item.className = 'legend-item';
		const dot = document.createElement('span');
		dot.className = 'dot';
		dot.style.background = member.color;
		item.appendChild(dot);
		const label = document.createElement('span');
		label.textContent = member.name;
		item.appendChild(label);
		legend.appendChild(item);
	});
}

function eventsForDate(dateObj) {
	return schedule.filter((ev) => dateObj >= ev.start && dateObj <= ev.end).sort((a, b) => a.memberIndex - b.memberIndex || a.end - b.end);
}

function render() {
	monthLabel.textContent = `${viewYear}년 ${viewMonth + 1}월`;
	grid.innerHTML = '';

	const firstOfMonth = new Date(viewYear, viewMonth, 1);
	const lastOfMonth = new Date(viewYear, viewMonth + 1, 0);

	// Monday of the week containing a given date (Mon=0 ... Sun=6 offset)
	function mondayOf(date) {
		const offset = (date.getDay() + 6) % 7;
		const d = new Date(date);
		d.setDate(d.getDate() - offset);
		return d;
	}
	function fridayOf(date) {
		const monday = mondayOf(date);
		const d = new Date(monday);
		d.setDate(d.getDate() + 4);
		return d;
	}

	const rangeStart = mondayOf(firstOfMonth);
	const rangeEnd = fridayOf(lastOfMonth);

	const cells = [];
	const cursor = new Date(rangeStart);
	while (cursor <= rangeEnd) {
		const dow = cursor.getDay();
		if (dow >= 1 && dow <= 5) {
			cells.push({
				date: new Date(cursor),
				out: cursor.getMonth() !== viewMonth || cursor.getFullYear() !== viewYear,
			});
		}
		cursor.setDate(cursor.getDate() + 1);
	}

	const weeks = [];
	for (let i = 0; i < cells.length; i += 5) {
		weeks.push(cells.slice(i, i + 5));
	}

	weeks.forEach((week) => {
		const inMonthDates = week.map((c) => c.date);

		// 이번 주에 걸리는 일정을 시작일 → 담당자 순으로 정렬한 뒤,
		// 각 일정에 대해 겹치지 않는 가장 위쪽(번호 작은) 레인을 first-fit으로 배정합니다.
		const weekEvents = schedule.filter((ev) => inMonthDates.some((date) => date >= ev.start && date <= ev.end));

		const rowOccupied = []; // rowOccupied[row] = 그 줄에 이미 배치된 일정들의 {start, end} 목록
		const weekRow = new Map();
		function rowIsFreeFor(row, start, end) {
			const occ = rowOccupied[row];
			return !occ || !occ.some((r) => start <= r.end && end >= r.start);
		}
		function occupyRow(row, ev) {
			(rowOccupied[row] || (rowOccupied[row] = [])).push({ start: ev.start, end: ev.end });
		}

		const sorted = [...weekEvents].sort((a, b) => a.start - b.start || a.memberIndex - b.memberIndex || a.end - b.end);
		sorted.forEach((ev) => {
			let row = 0;
			while (!rowIsFreeFor(row, ev.start, ev.end)) row++;
			weekRow.set(ev, row);
			occupyRow(row, ev);
		});

		const rowCount = Math.max(rowOccupied.length, 1);

		const weekEl = document.createElement('div');
		weekEl.className = 'week';

		week.forEach((c, colIdx) => {
			const cell = document.createElement('div');
			cell.className = 'cell' + (c.out ? ' out' : '');
			cell.style.gridColumn = `${colIdx + 1}`;

			const isToday = !c.out && sameDate(c.date, today);
			const isSelected = !c.out && sameDate(c.date, selectedDate);
			if (isToday) cell.classList.add('today');
			if (isSelected) cell.classList.add('selected');

			const head = document.createElement('div');
			head.className = 'cell-head';

			const num = document.createElement('div');
			num.className = 'date-num';
			num.textContent = c.date.getDate();
			head.appendChild(num);

			if (memosForDate(c.date).length > 0) {
				const dot = document.createElement('span');
				dot.className = 'memo-dot';
				head.appendChild(dot);
			}

			const holidayName = !c.out && KR_HOLIDAYS[dateKey(c.date)];
			if (holidayName) {
				cell.classList.add('holiday-cell');
				if (!isToday) num.classList.add('holiday');
				const holidayLabel = document.createElement('span');
				holidayLabel.className = 'holiday-label';
				holidayLabel.textContent = holidayName;
				head.appendChild(holidayLabel);
			}

			cell.appendChild(head);

			cell.addEventListener('click', () => {
				selectedDate = new Date(c.date);
				if (c.out) {
					viewYear = selectedDate.getFullYear();
					viewMonth = selectedDate.getMonth();
				}
				render();
			});

			weekEl.appendChild(cell);
		});

		// 담당자 막대: 요일 셀 하나하나가 아니라, 이번 주에 걸친 구간 전체를 진짜 하나의
		// 요소로 그려서 (grid-column을 span) 날짜 경계마다 끊기지 않는 실제 막대로 만듭니다.
		const barsEl = document.createElement('div');
		barsEl.className = 'week-bars';
		barsEl.style.gridTemplateRows = `repeat(${rowCount}, var(--lane-h))`;

		weekEvents.forEach((ev) => {
			const datesInRange = inMonthDates.filter((date) => date >= ev.start && date <= ev.end);
			if (!datesInRange.length) return;
			const segStart = datesInRange[0];
			const segEnd = datesInRange[datesInRange.length - 1];
			const colStart = week.findIndex((c) => sameDate(c.date, segStart));
			const colEnd = week.findIndex((c) => sameDate(c.date, segEnd));
			if (colStart === -1 || colEnd === -1) return;

			const bar = document.createElement('div');
			bar.className = 'bar';
			const member = MEMBERS[ev.memberIndex];
			bar.style.background = member.color;
			bar.style.gridColumn = `${colStart + 1} / ${colEnd + 2}`;
			bar.style.gridRow = `${weekRow.get(ev) + 1}`;
			if (sameDate(segStart, ev.start)) bar.classList.add('round-left');
			if (sameDate(segEnd, ev.end)) bar.classList.add('round-right');

			const catMatch = ev.title.match(/^\[([^\]]+)\]\s*/);
			if (catMatch) {
				const badge = document.createElement('span');
				badge.className = `bar-badge bar-badge--${catMatch[1].toLowerCase()}`;
				badge.textContent = catMatch[1];
				bar.appendChild(badge);
			}
			const barText = document.createElement('span');
			barText.className = 'bar-text';
			barText.textContent = catMatch ? ev.title.slice(catMatch[0].length) : ev.title;
			bar.appendChild(barText);


			barsEl.appendChild(bar);

			datesInRange.forEach((date) => {
				if (!KR_HOLIDAYS[dateKey(date)]) return;
				const colIdx = week.findIndex((c) => sameDate(c.date, date));
				if (colIdx === -1) return;
				const overlay = document.createElement('div');
				overlay.className = 'bar-holiday-overlay';
				overlay.style.gridColumn = `${colIdx + 1}`;
				overlay.style.gridRow = `${weekRow.get(ev) + 1}`;

				const isFirst = colIdx === colStart;
				const isLast = colIdx === colEnd;
				const leftArrow = isFirst && !sameDate(segStart, ev.start);
				const rightArrow = isLast && !sameDate(segEnd, ev.end);
				const leftRound = isFirst && sameDate(segStart, ev.start);
				const rightRound = isLast && sameDate(segEnd, ev.end);

				if (leftArrow && rightArrow) {
					overlay.style.clipPath = 'polygon(8px 0, calc(100% - 8px) 0, 100% 50%, calc(100% - 8px) 100%, 8px 100%, 0 50%)';
				} else if (leftArrow) {
					overlay.style.clipPath = 'polygon(8px 0, 100% 0, 100% 100%, 8px 100%, 0 50%)';
				} else if (rightArrow) {
					overlay.style.clipPath = 'polygon(0 0, calc(100% - 8px) 0, 100% 50%, calc(100% - 8px) 100%, 0 100%)';
				}
				if (leftRound) overlay.style.marginLeft = 'var(--bar-gap)';
				if (rightRound) overlay.style.marginRight = 'var(--bar-gap)';

				barsEl.appendChild(overlay);
			});
		});

		weekEl.appendChild(barsEl);
		grid.appendChild(weekEl);
	});

	renderEventList();
}

function renderWeekSummary() {
	const offset = (selectedDate.getDay() + 6) % 7;
	const monday = new Date(selectedDate);
	monday.setDate(selectedDate.getDate() - offset);
	const friday = new Date(monday);
	friday.setDate(monday.getDate() + 4);

	const completed = schedule.filter((ev) => ev.end >= monday && ev.end <= friday);

	weekSummary.innerHTML = '';

	const fmt = (d) => `${d.getMonth() + 1}/${d.getDate()}`;
	const label = document.createElement('h2');
	label.textContent = `${fmt(monday)} ~ ${fmt(friday)} 완료 예정`;
	weekSummary.appendChild(label);

	if (completed.length === 0) {
		const empty = document.createElement('p');
		empty.className = 'empty-note';
		empty.textContent = '완료된 일감이 없습니다.';
		weekSummary.appendChild(empty);
	} else {
		const counts = {};
		completed.forEach((ev) => {
			const match = ev.title.match(/^\[([^\]]+)\]/);
			const cat = match ? match[1] : '기타';
			counts[cat] = (counts[cat] || 0) + 1;
		});
		const chips = document.createElement('div');
		chips.className = 'week-summary-chips';
		const ORDER = ['SR', 'EV', 'CD'];
		const sorted = [...ORDER.filter((c) => counts[c]), ...Object.keys(counts).filter((c) => !ORDER.includes(c))];
		sorted.forEach((cat) => {
			const chip = document.createElement('span');
			chip.className = 'week-summary-chip';
			const badge = document.createElement('span');
			badge.className = `bar-badge bar-badge--${cat.toLowerCase()}`;
			badge.textContent = cat;
			chip.appendChild(badge);
			const countText = document.createElement('span');
			countText.textContent = ` ${counts[cat]}건`;
			chip.appendChild(countText);
			chips.appendChild(chip);
		});
		weekSummary.appendChild(chips);
	}
}

function renderEventList() {
	renderWeekSummary();
	const dateMemos = memosForDate(selectedDate);
	memoList.innerHTML = '';
	if (dateMemos.length > 0) {
		memoSection.style.display = '';
		memoLabel_el.textContent = `${selectedDate.getFullYear()}년 ${selectedDate.getMonth() + 1}월 ${selectedDate.getDate()}일 메모`;
		dateMemos.forEach((m) => {
			const li = document.createElement('li');
			li.textContent = memoLabel(m, selectedDate);
			memoList.appendChild(li);
		});
	} else {
		memoSection.style.display = 'none';
	}
	const y = selectedDate.getFullYear();
	const m = selectedDate.getMonth();
	const d = selectedDate.getDate();
	selectedLabel.textContent = `${y}년 ${m + 1}월 ${d}일 일정`;

	const evts = eventsForDate(selectedDate);
	eventList.innerHTML = '';
	if (evts.length === 0) {
		const li = document.createElement('li');
		li.innerHTML = `<span class="empty-note">등록된 일정이 없습니다.</span>`;
		eventList.appendChild(li);
		return;
	}
	evts.forEach((ev) => {
		const member = MEMBERS[ev.memberIndex];
		const li = document.createElement('li');
		const dot = document.createElement('span');
		dot.className = 'dot';
		dot.style.background = member.color;
		li.appendChild(dot);
		const catMatch = ev.title.match(/^\[([^\]]+)\]\s*/);
		if (catMatch) {
			const badge = document.createElement('span');
			badge.className = `bar-badge bar-badge--${catMatch[1].toLowerCase()}`;
			badge.textContent = catMatch[1];
			li.appendChild(badge);
		}
		const span = document.createElement('span');
		span.textContent = `${member.name} · ${catMatch ? ev.title.slice(catMatch[0].length) : ev.title}`;
		if (sameDate(selectedDate, ev.end)) {
			span.classList.add('deadline-text');
		}
		li.appendChild(span);
		if (sameDate(selectedDate, ev.end)) {
			const badge = document.createElement('span');
			badge.className = 'badge';
			badge.textContent = '산출일';
			li.appendChild(badge);
		}
		eventList.appendChild(li);
	});
}

let statsFilter = null; // null = 전체, {year, month} = 특정 월

function renderStatsBody() {
	const body = document.getElementById('statsBody');
	body.innerHTML = '';

	// 월 목록 추출 (종료일 기준)
	const monthSet = new Set();
	schedule.forEach((ev) => {
		monthSet.add(`${ev.end.getFullYear()}-${String(ev.end.getMonth()).padStart(2, '0')}`);
	});
	const months = Array.from(monthSet)
		.sort()
		.map((key) => {
			const [y, m] = key.split('-').map(Number);
			return { year: y, month: m };
		});

	// 월 드롭다운
	const filters = document.createElement('div');
	filters.className = 'stats-filters';

	const select = document.createElement('select');
	select.className = 'stats-select';

	const allOpt = document.createElement('option');
	allOpt.value = '';
	allOpt.textContent = '전체 기간';
	select.appendChild(allOpt);

	months.forEach(({ year, month }) => {
		const opt = document.createElement('option');
		opt.value = `${year}-${month}`;
		opt.textContent = `${year}년 ${month + 1}월`;
		if (statsFilter && statsFilter.year === year && statsFilter.month === month) opt.selected = true;
		select.appendChild(opt);
	});

	select.addEventListener('change', () => {
		if (!select.value) {
			statsFilter = null;
		} else {
			const [y, m] = select.value.split('-').map(Number);
			statsFilter = { year: y, month: m };
		}
		renderStatsBody();
	});

	filters.appendChild(select);
	body.appendChild(filters);

	// 일정 필터링 (종료일 기준)
	const filtered = statsFilter
		? schedule.filter((ev) => ev.end.getFullYear() === statsFilter.year && ev.end.getMonth() === statsFilter.month)
		: schedule;

	const ORDER = ['SR', 'EV', 'CD'];
	const CAT_COLORS = { SR: '#6366f1', EV: '#10b981', CD: '#f59e0b' };

	// 멤버별 집계
	const memberData = MEMBERS.filter((m) => m.name !== '미정').map((member) => {
		const memberIdx = MEMBERS.findIndex((m) => m.name === member.name);
		const memberEvents = filtered.filter((ev) => ev.memberIndex === memberIdx);
		const counts = {};
		memberEvents.forEach((ev) => {
			const match = ev.title.match(/^\[([^\]]+)\]/);
			const cat = match ? match[1] : '기타';
			counts[cat] = (counts[cat] || 0) + 1;
		});
		const total = Object.values(counts).reduce((a, b) => a + b, 0);
		return { member, counts, total };
	});

	const maxTotal = Math.max(...memberData.map((d) => d.total), 1);

	// 카드 렌더링
	const cards = document.createElement('div');
	cards.className = 'stats-cards';

	memberData.forEach(({ member, counts, total }) => {
		const card = document.createElement('div');
		card.className = 'stats-card';

		// 카드 헤더: 아바타 + 이름 + 합계 뱃지
		const cardHead = document.createElement('div');
		cardHead.className = 'stats-card-head';

		const avatar = document.createElement('span');
		avatar.className = 'stats-avatar';
		avatar.style.background = member.color;
		avatar.textContent = member.name[0];
		cardHead.appendChild(avatar);

		const nameEl = document.createElement('span');
		nameEl.className = 'stats-name';
		nameEl.textContent = member.name;
		cardHead.appendChild(nameEl);

		const totalBadge = document.createElement('span');
		totalBadge.className = 'stats-total-badge';
		totalBadge.textContent = `${total}건`;
		cardHead.appendChild(totalBadge);

		card.appendChild(cardHead);

		// 진행 바
		const barTrack = document.createElement('div');
		barTrack.className = 'stats-bar-track';
		const barFill = document.createElement('div');
		barFill.className = 'stats-bar-fill';
		barFill.style.width = `${(total / maxTotal) * 100}%`;
		barFill.style.background = member.color;
		barTrack.appendChild(barFill);
		card.appendChild(barTrack);

		// 카테고리 뱃지
		const cats = document.createElement('div');
		cats.className = 'stats-cats';
		ORDER.forEach((cat) => {
			const count = counts[cat] || 0;
			const pill = document.createElement('span');
			pill.className = 'stats-cat-pill';
			pill.style.background = `${CAT_COLORS[cat]}18`;
			pill.style.color = CAT_COLORS[cat];
			pill.style.border = `1px solid ${CAT_COLORS[cat]}30`;
			pill.innerHTML = `<b>${cat}</b> ${count}`;
			cats.appendChild(pill);
		});
		card.appendChild(cats);

		cards.appendChild(card);
	});

	body.appendChild(cards);
}

function openStatsModal() {
	statsFilter = null;
	renderStatsBody();
	document.getElementById('statsModal').classList.add('open');
	document.body.style.overflow = 'hidden';
}

function closeStatsModal() {
	document.getElementById('statsModal').classList.remove('open');
	document.body.style.overflow = '';
}

document.getElementById('statsBtn').addEventListener('click', openStatsModal);
document.getElementById('statsClose').addEventListener('click', closeStatsModal);
document.getElementById('statsModal').addEventListener('click', (e) => {
	if (e.target === e.currentTarget) closeStatsModal();
});

const KST = 9 * 3600 * 1000;
const projectStart = new Date('2026-07-01T00:00:00+09:00');
const dayCount = Math.floor((Date.now() + KST) / 86400000) - Math.floor((projectStart.getTime() + KST) / 86400000) + 1;
document.getElementById('dayCount').textContent = dayCount;

document.getElementById('prevBtn').addEventListener('click', () => {
	viewMonth--;
	if (viewMonth < 0) {
		viewMonth = 11;
		viewYear--;
	}
	render();
});
document.getElementById('nextBtn').addEventListener('click', () => {
	viewMonth++;
	if (viewMonth > 11) {
		viewMonth = 0;
		viewYear++;
	}
	render();
});
document.getElementById('todayBtn').addEventListener('click', () => {
	viewYear = today.getFullYear();
	viewMonth = today.getMonth();
	selectedDate = new Date(today.getFullYear(), today.getMonth(), today.getDate());
	render();
});

renderLegend();
render();
