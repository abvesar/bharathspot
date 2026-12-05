import type { CurrencyCode } from "../types";

export function formatMoney(
  usdAmount: number,
  currency: CurrencyCode,
  usdToInr: number,
  decimals = 2
): string {
  const value = currency === "INR" ? usdAmount * usdToInr : usdAmount;
  const locale = currency === "INR" ? "en-IN" : "en-US";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function formatCompactMoney(
  usdAmount: number,
  currency: CurrencyCode,
  usdToInr: number
): string {
  const value = currency === "INR" ? usdAmount * usdToInr : usdAmount;
  const locale = currency === "INR" ? "en-IN" : "en-US";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatISTTime(isoString?: string): string {
  if (!isoString) return "";
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(dt) + " IST";
}
