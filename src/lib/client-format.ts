// Semua waktu selalu ditampilkan dalam WIB (Asia/Jakarta).
const WIB_TIME_ZONE = "Asia/Jakarta";

export function formatWibClock(epochMs: number, _timeZone = "Asia/Jakarta"): string {
  const date = new Date(epochMs);
  const parts = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: WIB_TIME_ZONE,
  }).formatToParts(date);
  const h = parts.find((p) => p.type === "hour")?.value ?? "00";
  const m = parts.find((p) => p.type === "minute")?.value ?? "00";
  const s = parts.find((p) => p.type === "second")?.value ?? "00";
  return `${h}:${m}:${s} WIB`;
}

export function formatWibDateFull(
  epochMs: number,
  _timeZone = "Asia/Jakarta"
): string {
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: WIB_TIME_ZONE,
  }).format(new Date(epochMs));
}

export function formatWibDateShort(
  iso: string,
  _timeZone = "Asia/Jakarta"
): string {
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: WIB_TIME_ZONE,
  }).format(new Date(iso));
}

export function formatWibTimeWindow(
  startIso: string,
  endIso: string,
  _timeZone = "Asia/Jakarta"
): string {
  const fmt = (iso: string) => {
    const parts = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: WIB_TIME_ZONE,
    }).formatToParts(new Date(iso));
    const h = parts.find((p) => p.type === "hour")?.value ?? "00";
    const m = parts.find((p) => p.type === "minute")?.value ?? "00";
    return `${h}:${m}`;
  };
  return `${fmt(startIso)} – ${fmt(endIso)} WIB`;
}

export function formatCountdown(targetIso: string, serverNowMs: number): string {
  const diffMs = Math.max(0, new Date(targetIso).getTime() - serverNowMs);
  const totalSeconds = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (days > 0) {
    return `${days} hari ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export function toJakartaInputValue(iso: string): string {
  const date = new Date(iso);
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

export function fromJakartaInputToUtcIso(localValue: string): string {
  // Input format from <input type="datetime-local">: YYYY-MM-DDTHH:mm (interpreted as Asia/Jakarta UTC+7)
  if (!localValue) return new Date().toISOString();
  return new Date(`${localValue}:00+07:00`).toISOString();
}
