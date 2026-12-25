// แม่แบบค่าเริ่มต้นสำหรับโรงเรียน (แก้ภายหลังได้ในหน้าตั้งค่า)

export const GRADE_TEMPLATES = {
  kindergarten: [
    ['K1', 'อ.1', 'kindergarten'], ['K2', 'อ.2', 'kindergarten'], ['K3', 'อ.3', 'kindergarten'],
  ],
  primary: [
    ['P1', 'ป.1', 'primary'], ['P2', 'ป.2', 'primary'], ['P3', 'ป.3', 'primary'],
    ['P4', 'ป.4', 'primary'], ['P5', 'ป.5', 'primary'], ['P6', 'ป.6', 'primary'],
  ],
  lower_secondary: [
    ['M1', 'ม.1', 'lower_secondary'], ['M2', 'ม.2', 'lower_secondary'], ['M3', 'ม.3', 'lower_secondary'],
  ],
  upper_secondary: [
    ['M4', 'ม.4', 'upper_secondary'], ['M5', 'ม.5', 'upper_secondary'], ['M6', 'ม.6', 'upper_secondary'],
  ],
};

// เวลาคาบเริ่มต้น: เข้าแถว 07:50 คาบละ 50 นาที พักเที่ยงหลังคาบ 4
export function defaultSlots(periods = 8, lineup = '07:50', start = '08:30', minutes = 50, lunchAfter = 4, lunchMinutes = 60) {
  const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const toTime = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const slots = [{ slot: 0, label: 'เข้าแถว', starts: lineup, ends: toTime(toMin(lineup) + 20) }];
  let t = toMin(start);
  for (let p = 1; p <= periods; p++) {
    slots.push({ slot: p, label: `คาบ ${p}`, starts: toTime(t), ends: toTime(t + minutes) });
    t += minutes;
    if (p === lunchAfter) t += lunchMinutes;
  }
  return slots;
}

// เกณฑ์ตั้งต้น: ค่าตัวเลขเป็นค่าแนะนำ โรงเรียนปรับได้
export const RULE_TEMPLATES = {
  secondary: {
    goodness: { start_points: 0, reset_each_term: true, big_score_needs_approval_over: 0 },
    late: { late_after_minutes: 0, detention_after_lates_per_month: 5 },
    detention: { enabled: true, repeat_case_every: 5, repeat_case_points: -20 },
  },
  primary: {
    goodness: { start_points: 0, reset_each_term: true, big_score_needs_approval_over: 0 },
    late: { late_after_minutes: 0, detention_after_lates_per_month: 0 },
    detention: { enabled: false },
  },
};
