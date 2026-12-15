// Stable identifiers preserve existing accounts and authorization rules.
export const rolePresentation = [
  ["Master", "اداره عامه"],
  ["Helper", "اداره"],
  ["Design", "تصميم"],
  ["Operator", "اداره عملاء"],
  ["Supervisor", "اشراف"],
  ["Purchasing", "مسؤول مشتريات"],
  ["Storekeeper", "مسؤول مخزن"],
  ["Finishing", "تشطيب"],
  ["Worker", "طباعه"],
  ["Finish", "خياطه"],
] as const;

export function roleLabel(name: string): string {
  return rolePresentation.find(([key]) => key === name)?.[1] || name;
}

export function sortRoles<T extends { name: string }>(roles: T[]): T[] {
  const rank = (name: string) => {
    const index = rolePresentation.findIndex(([key, label]) => key === name || label === name);
    return index < 0 ? rolePresentation.length : index;
  };
  return [...roles].sort((a, b) => rank(a.name) - rank(b.name));
}
