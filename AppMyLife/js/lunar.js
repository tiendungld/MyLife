/*
 * Lịch Âm Việt Nam — thuật toán thiên văn (Hồ Ngọc Đức, dựa theo "Astronomical Algorithms" của Jean Meeus)
 * Múi giờ chuẩn: GMT+7 (Việt Nam). Hỗ trợ khoảng năm 1800 – 2199.
 */
(function (global) {
  'use strict';
  const TZ = 7.0;
  const PI = Math.PI;
  const INT = Math.floor;

  const CAN = ['Giáp', 'Ất', 'Bính', 'Đinh', 'Mậu', 'Kỷ', 'Canh', 'Tân', 'Nhâm', 'Quý'];
  const CHI = ['Tý', 'Sửu', 'Dần', 'Mão', 'Thìn', 'Tỵ', 'Ngọ', 'Mùi', 'Thân', 'Dậu', 'Tuất', 'Hợi'];
  const TUAN = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
  const TIETKHI = ['Xuân phân', 'Thanh minh', 'Cốc vũ', 'Lập hạ', 'Tiểu mãn', 'Mang chủng',
    'Hạ chí', 'Tiểu thử', 'Đại thử', 'Lập thu', 'Xử thử', 'Bạch lộ',
    'Thu phân', 'Hàn lộ', 'Sương giáng', 'Lập đông', 'Tiểu tuyết', 'Đại tuyết',
    'Đông chí', 'Tiểu hàn', 'Đại hàn', 'Lập xuân', 'Vũ thủy', 'Kinh trập'];
  const GIO_HD = ['110100101100', '001101001011', '110011010010', '101100110100', '001011001101', '010010110011'];
  const THANG_AM = ['Giêng', 'Hai', 'Ba', 'Tư', 'Năm', 'Sáu', 'Bảy', 'Tám', 'Chín', 'Mười', 'Một', 'Chạp'];

  /* ---------- Julian Day Number ---------- */
  function jdFromDate(dd, mm, yy) {
    const a = INT((14 - mm) / 12);
    const y = yy + 4800 - a;
    const m = mm + 12 * a - 3;
    let jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - INT(y / 100) + INT(y / 400) - 32045;
    if (jd < 2299161) jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - 32083;
    return jd;
  }

  function jdToDate(jd) {
    let b, c;
    if (jd > 2299160) {
      const a = jd + 32044;
      b = INT((4 * a + 3) / 146097);
      c = a - INT((b * 146097) / 4);
    } else {
      b = 0;
      c = jd + 32082;
    }
    const d = INT((4 * c + 3) / 1461);
    const e = c - INT((1461 * d) / 4);
    const m = INT((5 * e + 2) / 153);
    const day = e - INT((153 * m + 2) / 5) + 1;
    const month = m + 3 - 12 * INT(m / 10);
    const year = b * 100 + d - 4800 + INT(m / 10);
    return [day, month, year];
  }

  /* ---------- Thiên văn: Sóc (trăng mới) & Kinh độ Mặt Trời ---------- */
  function newMoon(k) {
    const T = k / 1236.85, T2 = T * T, T3 = T2 * T, dr = PI / 180;
    let Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
    Jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
    const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
    const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
    const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
    let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
    C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
    C1 = C1 - 0.0004 * Math.sin(dr * 3 * Mpr);
    C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
    C1 = C1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
    C1 = C1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
    C1 = C1 + 0.0010 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
    let deltat;
    if (T < -11) deltat = 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3;
    else deltat = -0.000278 + 0.000265 * T + 0.000262 * T2;
    return Jd1 + C1 - deltat;
  }

  function sunLongitude(jdn) {
    const T = (jdn - 2451545.0) / 36525, T2 = T * T, dr = PI / 180;
    const M = 357.52910 + 35999.05030 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
    const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
    let DL = (1.914600 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
    DL += (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.000290 * Math.sin(dr * 3 * M);
    let L = (L0 + DL) * dr;
    L = L - PI * 2 * INT(L / (PI * 2));
    return L; // radian [0, 2π)
  }

  function getSunLongitude(dayNumber, tz) {
    return INT(sunLongitude(dayNumber - 0.5 - tz / 24) / PI * 6);
  }

  function getNewMoonDay(k, tz) {
    return INT(newMoon(k) + 0.5 + tz / 24);
  }

  function getLunarMonth11(yy, tz) {
    const off = jdFromDate(31, 12, yy) - 2415021;
    const k = INT(off / 29.530588853);
    let nm = getNewMoonDay(k, tz);
    if (getSunLongitude(nm, tz) >= 9) nm = getNewMoonDay(k - 1, tz);
    return nm;
  }

  function getLeapMonthOffset(a11, tz) {
    const k = INT((a11 - 2415021.076998695) / 29.530588853 + 0.5);
    let last, i = 1;
    let arc = getSunLongitude(getNewMoonDay(k + i, tz), tz);
    do {
      last = arc;
      i++;
      arc = getSunLongitude(getNewMoonDay(k + i, tz), tz);
    } while (arc !== last && i < 14);
    return i - 1;
  }

  /* ---------- Chuyển đổi ---------- */
  function solar2lunar(dd, mm, yy, tz = TZ) {
    const dayNumber = jdFromDate(dd, mm, yy);
    const k = INT((dayNumber - 2415021.076998695) / 29.530588853);
    let monthStart = getNewMoonDay(k + 1, tz);
    if (monthStart > dayNumber) monthStart = getNewMoonDay(k, tz);
    let a11 = getLunarMonth11(yy, tz);
    let b11 = a11;
    let lunarYear;
    if (a11 >= monthStart) {
      lunarYear = yy;
      a11 = getLunarMonth11(yy - 1, tz);
    } else {
      lunarYear = yy + 1;
      b11 = getLunarMonth11(yy + 1, tz);
    }
    const lunarDay = dayNumber - monthStart + 1;
    const diff = INT((monthStart - a11) / 29);
    let lunarLeap = 0;
    let lunarMonth = diff + 11;
    if (b11 - a11 > 365) {
      const leapMonthDiff = getLeapMonthOffset(a11, tz);
      if (diff >= leapMonthDiff) {
        lunarMonth = diff + 10;
        if (diff === leapMonthDiff) lunarLeap = 1;
      }
    }
    if (lunarMonth > 12) lunarMonth -= 12;
    if (lunarMonth >= 11 && diff < 4) lunarYear -= 1;
    return [lunarDay, lunarMonth, lunarYear, lunarLeap];
  }

  function lunar2solar(lunarDay, lunarMonth, lunarYear, lunarLeap = 0, tz = TZ) {
    let a11, b11;
    if (lunarMonth < 11) {
      a11 = getLunarMonth11(lunarYear - 1, tz);
      b11 = getLunarMonth11(lunarYear, tz);
    } else {
      a11 = getLunarMonth11(lunarYear, tz);
      b11 = getLunarMonth11(lunarYear + 1, tz);
    }
    const k = INT(0.5 + (a11 - 2415021.076998695) / 29.530588853);
    let off = lunarMonth - 11;
    if (off < 0) off += 12;
    if (b11 - a11 > 365) {
      const leapOff = getLeapMonthOffset(a11, tz);
      let leapMonth = leapOff - 2;
      if (leapMonth < 0) leapMonth += 12;
      if (lunarLeap !== 0 && lunarMonth !== leapMonth) return [0, 0, 0];
      else if (lunarLeap !== 0 || off >= leapOff) off += 1;
    }
    const monthStart = getNewMoonDay(k + off, tz);
    return jdToDate(monthStart + lunarDay - 1);
  }

  /* ---------- Bộ nhớ đệm theo JD ---------- */
  const cache = new Map();
  function lunarOfJd(jd) {
    let v = cache.get(jd);
    if (!v) {
      const [d, m, y] = jdToDate(jd);
      const l = solar2lunar(d, m, y, TZ);
      v = { day: l[0], month: l[1], year: l[2], leap: l[3] };
      cache.set(jd, v);
    }
    return v;
  }

  /** Số ngày của tháng âm chứa ngày jd */
  function lunarMonthLength(jd) {
    const l = lunarOfJd(jd);
    const start = jd - l.day + 1;
    return lunarOfJd(start + 29).day === 1 ? 29 : 30;
  }

  /** JD của ngày âm (d/m) trong năm âm y (tháng thường). Ngày 30 ở tháng thiếu -> lấy ngày 29. */
  function lunarToJd(d, m, y) {
    const s = lunar2solar(d, m, y, 0, TZ);
    if (!s[0]) return null;
    let jd = jdFromDate(s[0], s[1], s[2]);
    if (d === 30 && lunarOfJd(jd).day !== 30) jd -= 1;
    return jd;
  }

  /* ---------- Can Chi, tiết khí, giờ hoàng đạo ---------- */
  const canChiYear = (y) => CAN[(y + 6) % 10] + ' ' + CHI[(y + 8) % 12];
  const canChiMonth = (m, y) => CAN[(y * 12 + m + 3) % 10] + ' ' + CHI[(m + 1) % 12];
  const canChiDay = (jd) => CAN[(jd + 9) % 10] + ' ' + CHI[(jd + 1) % 12];
  const weekday = (jd) => (jd + 1) % 7; // 0 = Chủ nhật

  function tietKhi(jd) {
    return TIETKHI[INT(sunLongitude(jd + 1 - 0.5 - TZ / 24) / PI * 12)];
  }

  function gioHoangDao(jd) {
    const pattern = GIO_HD[((jd + 1) % 12) % 6];
    const out = [];
    for (let i = 0; i < 12; i++) {
      if (pattern.charAt(i) === '1') out.push({ chi: CHI[i], from: (i * 2 + 23) % 24, to: (i * 2 + 1) % 24 });
    }
    return out;
  }

  /* ---------- Ngày lễ ---------- */
  const SOLAR_HOLIDAYS = {
    '1-1': ['Tết Dương lịch', true],
    '3-2': ['Thành lập Đảng CSVN', false],
    '14-2': ['Lễ Tình nhân', false],
    '27-2': ['Ngày Thầy thuốc Việt Nam', false],
    '8-3': ['Quốc tế Phụ nữ', false],
    '26-3': ['Thành lập Đoàn TNCS HCM', false],
    '30-4': ['Giải phóng miền Nam', true],
    '1-5': ['Quốc tế Lao động', true],
    '19-5': ['Sinh nhật Bác Hồ', false],
    '1-6': ['Quốc tế Thiếu nhi', false],
    '28-6': ['Ngày Gia đình Việt Nam', false],
    '27-7': ['Ngày Thương binh Liệt sĩ', false],
    '19-8': ['Cách mạng Tháng Tám', false],
    '2-9': ['Quốc khánh', true],
    '10-10': ['Giải phóng Thủ đô', false],
    '20-10': ['Ngày Phụ nữ Việt Nam', false],
    '20-11': ['Ngày Nhà giáo Việt Nam', false],
    '22-12': ['Thành lập QĐND Việt Nam', false],
    '24-12': ['Lễ Giáng sinh', false],
  };
  const LUNAR_HOLIDAYS = {
    '1-1': ['Mùng 1 Tết Nguyên Đán', true],
    '2-1': ['Mùng 2 Tết Nguyên Đán', true],
    '3-1': ['Mùng 3 Tết Nguyên Đán', true],
    '15-1': ['Tết Nguyên Tiêu (Rằm tháng Giêng)', false],
    '3-3': ['Tết Hàn Thực', false],
    '10-3': ['Giỗ Tổ Hùng Vương', true],
    '15-4': ['Lễ Phật Đản', false],
    '5-5': ['Tết Đoan Ngọ', false],
    '15-7': ['Lễ Vu Lan', false],
    '15-8': ['Tết Trung Thu', false],
    '9-9': ['Tết Trùng Cửu', false],
    '10-10': ['Tết Thường Tân', false],
    '23-12': ['Ông Công Ông Táo', false],
  };

  function holidays(jd) {
    const [d, m] = jdToDate(jd);
    const l = lunarOfJd(jd);
    const out = [];
    const s = SOLAR_HOLIDAYS[d + '-' + m];
    if (s) out.push({ name: s[0], off: s[1], kind: 'solar' });
    if (!l.leap) {
      const h = LUNAR_HOLIDAYS[l.day + '-' + l.month];
      if (h) out.push({ name: h[0], off: h[1], kind: 'lunar' });
      if (l.month === 12) {
        const n = lunarOfJd(jd + 1);
        if (n.day === 1 && n.month === 1) out.push({ name: 'Tất niên — Đêm Giao thừa', off: true, kind: 'lunar' });
      }
    }
    return out;
  }

  /** Thông tin đầy đủ cho 1 ngày */
  function dayInfo(jd) {
    const [d, m, y] = jdToDate(jd);
    const l = lunarOfJd(jd);
    return {
      jd, day: d, month: m, year: y,
      weekday: weekday(jd), weekdayName: TUAN[weekday(jd)],
      lunar: l,
      lunarMonthName: THANG_AM[l.month - 1],
      lunarMonthLength: lunarMonthLength(jd),
      canChiDay: canChiDay(jd),
      canChiMonth: canChiMonth(l.month, l.year) + (l.leap ? ' (nhuận)' : ''),
      canChiYear: canChiYear(l.year),
      tietKhi: tietKhi(jd),
      gioHoangDao: gioHoangDao(jd),
      holidays: holidays(jd),
    };
  }

  /** "Hôm nay" theo giờ Việt Nam (GMT+7), bất kể múi giờ của thiết bị */
  function todayJdVN() {
    const t = new Date(Date.now() + TZ * 3600 * 1000);
    return jdFromDate(t.getUTCDate(), t.getUTCMonth() + 1, t.getUTCFullYear());
  }

  global.Lunar = {
    TZ, CAN, CHI, TUAN, THANG_AM, TIETKHI,
    jdFromDate, jdToDate, solar2lunar, lunar2solar,
    lunarOfJd, lunarToJd, lunarMonthLength,
    canChiYear, canChiMonth, canChiDay, weekday, tietKhi, gioHoangDao,
    holidays, dayInfo, todayJdVN,
  };
})(typeof window !== 'undefined' ? window : globalThis);
