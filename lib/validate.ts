const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function text(value: unknown, maxLength = 200): string {
  return String(value ?? "").trim().slice(0, maxLength);
}

export function colorText(value: unknown): string {
  const trimmed = text(value, 20);
  return /^#[0-9a-f]{6}$/i.test(trimmed) ? trimmed : "#3b82f6";
}

export function dateText(value: unknown, required = true): string {
  const trimmed = text(value, 10);
  if ((!trimmed && required) || (trimmed && !DATE_RE.test(trimmed))) {
    throw new Error("请选择有效日期");
  }
  return trimmed;
}

export function enumValue<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  const str = String(value ?? fallback) as T;
  if (!allowed.includes(str)) {
    throw new Error("选项不正确");
  }
  return str;
}

export function numberValue(value: unknown, min = 0, max = 1e9): number {
  const num = Number(value);
  return Number.isFinite(num) ? Math.min(max, Math.max(min, num)) : min;
}

export function urlText(value: unknown): string {
  const trimmed = text(value, 1000);
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (!["http:", "https:"].includes(parsed.protocol)) {
      throw new Error();
    }
    return parsed.toString();
  } catch {
    throw new Error("服务入口必须是 http 或 https 地址");
  }
}
