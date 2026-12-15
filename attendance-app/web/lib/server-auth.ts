function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left[index] ^ right[index];
  }
  return difference === 0;
}

async function digest(value: string): Promise<Uint8Array> {
  const encoded = new TextEncoder().encode(value);
  return new Uint8Array(await crypto.subtle.digest("SHA-256", encoded));
}

export async function hasFamilyAccess(request: Request, configuredCode: string | undefined): Promise<boolean> {
  if (!configuredCode) return false;
  const suppliedCode = request.headers.get("x-hibi-access-code")?.trim();
  if (!suppliedCode || suppliedCode.length > 128) return false;
  const [suppliedDigest, configuredDigest] = await Promise.all([digest(suppliedCode), digest(configuredCode)]);
  return bytesEqual(suppliedDigest, configuredDigest);
}

export async function hasAdminAccess(request: Request, configuredCode: string | undefined): Promise<boolean> {
  if (!configuredCode) return false;
  const suppliedCode = request.headers.get("x-hibi-admin-code")?.trim();
  if (!suppliedCode || suppliedCode.length > 128) return false;
  const [suppliedDigest, configuredDigest] = await Promise.all([digest(suppliedCode), digest(configuredCode)]);
  return bytesEqual(suppliedDigest, configuredDigest);
}

export async function hasRecordsReadAccess(
  request: Request,
  accessCode: string | undefined,
  adminCode: string | undefined,
): Promise<boolean> {
  const [member, admin] = await Promise.all([
    hasFamilyAccess(request, accessCode),
    hasAdminAccess(request, adminCode),
  ]);
  return member || admin;
}
