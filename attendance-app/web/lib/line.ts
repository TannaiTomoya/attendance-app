const PAIRING_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
// The Worker handles API requests even when the employee opens the Vercel app.
const WORKSPACE_URL = "https://tannai-kenki-attendance.vercel.app/#workspace";

function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index];
  return difference === 0;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export async function verifyLineSignature(rawBody: string, signature: string | null, channelSecret: string): Promise<boolean> {
  if (!signature || !channelSecret) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(channelSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signed = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(rawBody)));
  return bytesEqual(encoder.encode(bytesToBase64(signed)), encoder.encode(signature));
}

export async function hashPairingCode(code: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code.trim().toUpperCase())));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function createPairingCode(length = 10): string {
  const random = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(random, (value) => PAIRING_ALPHABET[value % PAIRING_ALPHABET.length]).join("");
}

export type PairingCommand = { kind: "user" | "group"; code: string };

export function parsePairingCommand(message: string): PairingCommand | null {
  const normalized = message.trim().replace(/[\u3000\s]+/g, " ");
  const user = /^(?:LINE)?連携 ([A-Z0-9]{6,32})$/i.exec(normalized);
  if (user) return { kind: "user", code: user[1].toUpperCase() };
  const group = /^グループ登録 ([A-Z0-9]{6,32})$/i.exec(normalized);
  if (group) return { kind: "group", code: group[1].toUpperCase() };
  return null;
}

export function lineNotificationText(resource: string, data: Record<string, unknown>): string | null {
  const name = String(data.employee_name ?? data.name ?? "社員").trim().slice(0, 80);
  if (resource === "daily_reports") {
    return `【日報提出】\n${name}さんが${String(data.date ?? "")}の日報を提出しました。\n${WORKSPACE_URL}`;
  }
  if (resource === "attendance_records") {
    return `【退勤登録】\n${name}さんが${String(data.date ?? "")}の退勤を登録しました。\n${WORKSPACE_URL}`;
  }
  if (resource === "leave_requests") {
    return `【休暇申請】\n${name}さんから${String(data.target_date ?? "")}の申請が届きました。理由などの個人情報は管理画面で確認してください。\n${WORKSPACE_URL}`;
  }
  return null;
}
