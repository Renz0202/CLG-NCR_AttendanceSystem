export type ImportIdentity = {
  firstName: string;
  lastName: string;
  email: string;
};

export type ImportDuplicateMatch = {
  email: "existing" | "file" | null;
  name: "existing" | "file" | null;
};

function normalizeIdentityPart(value: string) {
  return value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

export function getUserNameKey(user: ImportIdentity) {
  const first = normalizeIdentityPart(user.firstName);
  const last = normalizeIdentityPart(user.lastName);
  return first && last ? JSON.stringify([first, last]) : "";
}

export function findImportDuplicateMatches(users: ImportIdentity[], existing: ImportIdentity[]): ImportDuplicateMatch[] {
  const existingEmails = new Set(existing.map((user) => normalizeIdentityPart(user.email)).filter(Boolean));
  const existingNames = new Set(existing.map(getUserNameKey).filter(Boolean));
  const fileEmails = new Set<string>();
  const fileNames = new Set<string>();

  return users.map((user) => {
    const email = normalizeIdentityPart(user.email);
    const name = getUserNameKey(user);
    const match: ImportDuplicateMatch = {
      email: email && existingEmails.has(email) ? "existing" : email && fileEmails.has(email) ? "file" : null,
      name: name && existingNames.has(name) ? "existing" : name && fileNames.has(name) ? "file" : null
    };
    if (email) fileEmails.add(email);
    if (name) fileNames.add(name);
    return match;
  });
}
