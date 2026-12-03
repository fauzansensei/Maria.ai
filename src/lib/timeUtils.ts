export interface DeviceTimeInfo {
  iso?: string;
  epochMs?: number;
  localTime?: string;
  localDate?: string;
  timeZone?: string;
  utcOffsetMinutes?: number;
  utcOffsetLabel?: string;
  regionTimeLabel?: string;
}

export interface ResolvedAuthoritativeTime {
  isoUtc: string;
  utcTime24: string;
  localTime24: string;
  localTimeShort: string;
  localDateId: string;
  localDateEn: string;
  dayPeriodId: 'pagi' | 'siang' | 'sore' | 'malam';
  dayPeriodEn: 'morning' | 'afternoon' | 'evening' | 'night';
  spokenTimeId: string;
  spokenTimeEn: string;
  timeZone: string;
  utcOffsetMinutes: number;
  utcOffsetLabel: string;
  regionTimeLabel: string;
  hour24: number;
  minute: number;
  second: number;
}

export function formatUtcOffsetLabel(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(Math.round(offsetMinutes));
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `UTC${sign}${hh}:${mm}`;
}

export function inferIndonesianRegionLabel(timeZone?: string, offsetMinutes?: number): string {
  const tz = (timeZone || '').trim();
  if (tz === 'Asia/Jakarta' || tz === 'Asia/Pontianak') return 'WIB';
  if (tz === 'Asia/Makassar' || tz === 'Asia/Ujung_Pandang') return 'WITA';
  if (tz === 'Asia/Jayapura') return 'WIT';
  if (offsetMinutes === 420 && (!tz || tz.startsWith('Asia/'))) return 'WIB';
  if (offsetMinutes === 480 && (!tz || tz.startsWith('Asia/'))) return 'WITA';
  if (offsetMinutes === 540 && (!tz || tz.startsWith('Asia/'))) return 'WIT';
  return '';
}

function getDayPeriodId(hour24: number): 'pagi' | 'siang' | 'sore' | 'malam' {
  if (hour24 >= 4 && hour24 < 11) return 'pagi';
  if (hour24 >= 11 && hour24 < 15) return 'siang';
  if (hour24 >= 15 && hour24 < 18) return 'sore';
  return 'malam';
}

function getDayPeriodEn(hour24: number): 'morning' | 'afternoon' | 'evening' | 'night' {
  if (hour24 >= 5 && hour24 < 12) return 'morning';
  if (hour24 >= 12 && hour24 < 17) return 'afternoon';
  if (hour24 >= 17 && hour24 < 21) return 'evening';
  return 'night';
}

function isValidIanaTimeZone(tz?: string): tz is string {
  if (!tz || typeof tz !== 'string') return false;
  const trimmed = tz.trim();
  if (!trimmed) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

function getZoneOffsetMinutesAt(date: Date, timeZone: string): number | null {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(date);
    const lookup: Record<string, number> = {};
    for (const p of parts) {
      if (p.type !== 'literal') lookup[p.type] = Number(p.value);
    }
    const hour = lookup.hour === 24 ? 0 : lookup.hour;
    const asUtcMs = Date.UTC(
      lookup.year,
      (lookup.month || 1) - 1,
      lookup.day || 1,
      hour || 0,
      lookup.minute || 0,
      lookup.second || 0
    );
    return Math.round((asUtcMs - Math.floor(date.getTime() / 1000) * 1000) / 60000);
  } catch {
    return null;
  }
}

/**
 * Built on the client right before calling AI APIs or Live setup.
 */
export function buildClientDeviceTime(now: Date = new Date()): DeviceTimeInfo {
  const detectedZone =
    typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone || '' : '';
  const utcOffsetMinutes = -now.getTimezoneOffset();
  const utcOffsetLabel = formatUtcOffsetLabel(utcOffsetMinutes);
  const regionTimeLabel = inferIndonesianRegionLabel(detectedZone, utcOffsetMinutes);

  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const localTime = `${hh}:${mm}:${ss}`;

  let localDate = '';
  try {
    localDate = now.toLocaleDateString('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    localDate = now.toDateString();
  }

  return {
    iso: now.toISOString(),
    epochMs: now.getTime(),
    localTime,
    localDate,
    timeZone: detectedZone || utcOffsetLabel,
    utcOffsetMinutes,
    utcOffsetLabel,
    regionTimeLabel,
  };
}

/**
 * Resolves authoritative current time on the server using NTP-accurate Date.now()
 * combined with the client's timezone / UTC offset so Maria never drifts or reads stale setup times.
 */
export function resolveAuthoritativeDeviceTime(deviceTime?: DeviceTimeInfo): ResolvedAuthoritativeTime {
  const now = new Date();
  const rawZone = deviceTime?.timeZone?.trim();
  const hasOffset =
    typeof deviceTime?.utcOffsetMinutes === 'number' &&
    Number.isFinite(deviceTime.utcOffsetMinutes) &&
    deviceTime.utcOffsetMinutes >= -720 &&
    deviceTime.utcOffsetMinutes <= 840;

  let usableZone: string | null = isValidIanaTimeZone(rawZone) ? rawZone : null;

  // Verify IANA zone matches reported device offset (guards against WebViews reporting 'UTC' while offset is UTC+7)
  if (usableZone && hasOffset) {
    const zoneOffset = getZoneOffsetMinutesAt(now, usableZone);
    if (zoneOffset !== null && Math.abs(zoneOffset - deviceTime!.utcOffsetMinutes!) > 5) {
      usableZone = null;
    }
  }

  let effectiveOffsetMinutes = 420; // Safe Indonesia fallback only if zero timezone hints exist
  if (usableZone) {
    effectiveOffsetMinutes = getZoneOffsetMinutesAt(now, usableZone) ?? (hasOffset ? deviceTime!.utcOffsetMinutes! : 0);
  } else if (hasOffset) {
    effectiveOffsetMinutes = Math.round(deviceTime!.utcOffsetMinutes!);
  }

  let hour24 = 0;
  let minute = 0;
  let second = 0;
  let localDateId = '';
  let localDateEn = '';

  if (usableZone) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: usableZone,
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).formatToParts(now);
      const map: Record<string, number> = {};
      for (const p of parts) {
        if (p.type !== 'literal') map[p.type] = Number(p.value);
      }
      hour24 = map.hour === 24 ? 0 : (map.hour || 0);
      minute = map.minute || 0;
      second = map.second || 0;

      localDateId = new Intl.DateTimeFormat('id-ID', {
        timeZone: usableZone,
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(now);
      localDateEn = new Intl.DateTimeFormat('en-US', {
        timeZone: usableZone,
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(now);
    } catch {
      usableZone = null;
    }
  }

  if (!usableZone) {
    const shifted = new Date(now.getTime() + effectiveOffsetMinutes * 60_000);
    hour24 = shifted.getUTCHours();
    minute = shifted.getUTCMinutes();
    second = shifted.getUTCSeconds();
    localDateId = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'UTC',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(shifted);
    localDateEn = new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(shifted);
  }

  const hh = String(hour24).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  const ss = String(second).padStart(2, '0');
  const localTime24 = `${hh}:${mm}:${ss}`;
  const localTimeShort = `${hh}:${mm}`;

  const utcOffsetLabel = formatUtcOffsetLabel(effectiveOffsetMinutes);
  const regionTimeLabel =
    deviceTime?.regionTimeLabel?.trim() ||
    inferIndonesianRegionLabel(usableZone || undefined, effectiveOffsetMinutes);
  const zoneSuffix = regionTimeLabel ? `${regionTimeLabel} (${utcOffsetLabel})` : utcOffsetLabel;

  const dayPeriodId = getDayPeriodId(hour24);
  const dayPeriodEn = getDayPeriodEn(hour24);

  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const amPm = hour24 >= 12 ? 'PM' : 'AM';

  const spokenTimeId = regionTimeLabel
    ? `pukul ${localTimeShort} ${dayPeriodId} ${regionTimeLabel}`
    : `pukul ${localTimeShort} ${dayPeriodId} (${utcOffsetLabel})`;
  const spokenTimeEn = `${hour12}:${mm} ${amPm} (${localTimeShort}, ${utcOffsetLabel})`;

  const utcHh = String(now.getUTCHours()).padStart(2, '0');
  const utcMm = String(now.getUTCMinutes()).padStart(2, '0');
  const utcSs = String(now.getUTCSeconds()).padStart(2, '0');

  return {
    isoUtc: now.toISOString(),
    utcTime24: `${utcHh}:${utcMm}:${utcSs} UTC`,
    localTime24: `${localTime24} ${zoneSuffix}`,
    localTimeShort,
    localDateId,
    localDateEn,
    dayPeriodId,
    dayPeriodEn,
    spokenTimeId,
    spokenTimeEn,
    timeZone: usableZone || rawZone || utcOffsetLabel,
    utcOffsetMinutes: effectiveOffsetMinutes,
    utcOffsetLabel,
    regionTimeLabel,
    hour24,
    minute,
    second,
  };
}

/**
 * Returns true only when the user is directly asking for their own current local time/date
 * (never for external cities, prayer times, match schedules, or store hours).
 */
export function isPureLocalTimeDateQuery(text: string): boolean {
  const normalized = (text || '').trim().toLowerCase();
  if (!normalized || normalized.length > 90) return false;
  if (
    /\b(di|in|at|jadwal|sholat|shalat|salat|imsak|buka|tutup|tayang|mulai|main|pertandingan|pesawat|kereta|flight|weather|cuaca)\b/i.test(
      normalized
    )
  ) {
    return false;
  }
  return /\b(jam\s+berapa(\s+(sekarang|nih|ya|skrg))?|sekarang\s+jam\s+berapa|pukul\s+berapa(\s+sekarang)?|tanggal\s+berapa(\s+(sekarang|hari\s+ini))?|hari\s+ini\s+(tanggal|hari)\s+berapa|what\s+time\s+is\s+it|current\s+time|what\s+day\s+is\s+(it|today))\b/i.test(
    normalized
  );
}
