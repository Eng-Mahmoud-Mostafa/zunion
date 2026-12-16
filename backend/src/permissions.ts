export const permissionKeys = [
  "dashboard.view", "orders.view", "orders.create", "orders.edit", "orders.delete", "orders.print", "orders.open", "orders.openFinishing",
  "customers.view", "customers.create", "customers.edit", "customers.delete", "customers.print",
  "purchases.view", "purchases.create", "purchases.fulfill", "purchases.approve",
  "stock.view", "stock.adjust", "stock.request", "stock.fulfill",
  "stock.view", "stock.adjust", "stock.request", "stock.fulfill",
  "products.view", "products.create", "products.edit", "products.delete", "products.print",
  "search.use", "expenses.view", "expenses.create", "expenses.print", "revenues.view", "revenues.create", "revenues.print",
  "dailyAccounts.view", "salaries.view",
  "operation.view", "operation.update", "operation.upload", "operation.print",
  "finishing.view", "finishing.update", "finishing.upload", "finishing.print",
  "reports.view", "reports.print", "import.export",
  "users.view", "users.create", "users.edit", "users.deactivate", "users.delete", "users.resetPassword", "users.resetAllPasswords",
  "roles.view", "roles.create", "roles.edit", "roles.delete", "permissions.manage", "audit.view", "settings.view", "machines.create", "machines.edit",
] as const;

export type PermissionKey = typeof permissionKeys[number];

export const allPermissionKeys: PermissionKey[] = [...permissionKeys];

export const masterProtectedPermissions: PermissionKey[] = [
  "users.view", "users.create", "users.edit", "users.deactivate", "users.delete", "users.resetPassword", "users.resetAllPasswords",
  "roles.view", "roles.create", "roles.edit", "roles.delete", "permissions.manage", "audit.view", "settings.view",
];

export const roleDefaultPermissions: Record<string, PermissionKey[]> = {
  Master: [...allPermissionKeys],
  Design: [],
  Helper: [
    "dashboard.view", "orders.view", "orders.create", "orders.edit", "orders.print",
    "customers.view", "customers.create", "customers.edit", "customers.print",
    "products.view", "stock.view", "search.use", "import.export",
  ],
  // Operator is shown as «اداره عملاء» (customer management) in the app.
  Operator: [
    "dashboard.view",
    "purchases.view", "purchases.create",
    "stock.view", "stock.request",
    "orders.view", "orders.create", "orders.edit", "orders.print",
    "customers.view", "customers.create", "customers.edit", "customers.print",
    "products.view", "products.create", "products.edit", "products.print",
    "search.use",
    "operation.view", "operation.update", "operation.upload", "operation.print",
    "finishing.view", "finishing.update", "finishing.upload", "finishing.print",
    "reports.view", "reports.print", "import.export",
  ],
  Supervisor: [
    "dashboard.view",
    "orders.view", "orders.open", "orders.create", "orders.edit", "orders.print",
    "purchases.view", "purchases.create",
    "stock.view", "stock.request",
    "products.view", "products.create", "products.edit", "products.print",
    "search.use",
    "operation.view", "operation.update", "operation.upload", "operation.print",
    "reports.view", "reports.print", "import.export",
  ],
  Worker: [
    "dashboard.view", "orders.view", "orders.edit", "orders.print",
    "products.view", "stock.view",
    "operation.view", "operation.update", "operation.upload", "operation.print",
  ],
  // مسؤول مشتريات: sees purchase requests and closes them (تم + price + details). Cannot write new requests,
  // and has no access to orders, customers or finance.
  Purchasing: [
    "purchases.view", "purchases.fulfill",
  ],
  // مسؤول مخزن: sees the stock and changes quantities only (in/out), and answers stock requests.
  // He cannot add, edit or delete products, and has no access to orders, customers or finance.
  Storekeeper: [
    "stock.view", "stock.adjust", "stock.fulfill",
  ],
  Finishing: [
    "finishing.view", "finishing.update", "finishing.upload", "finishing.print",
  ],
  Finish: [
    "orders.view", "orders.edit", "orders.print",
    "finishing.view", "finishing.update", "finishing.upload", "finishing.print",
  ],
};

/** One calculation: active configured role, allow overrides, then deny overrides.
 * Master retains the application's existing protected full-access behavior. */
export function effectivePermissions(user: { role?: string; permission_overrides?: { allow?: unknown; deny?: unknown } | null }, configured?: { status: string; permissions: unknown } | null): PermissionKey[] {
  if (configured?.status !== "active") return [];
  if (user.role === "Master") return [...allPermissionKeys];
  const base = new Set<PermissionKey>((Array.isArray(configured.permissions) ? configured.permissions : []).filter(isPermissionKey));
  for (const value of Array.isArray(user.permission_overrides?.allow) ? user.permission_overrides!.allow : []) if (isPermissionKey(value)) base.add(value);
  for (const value of Array.isArray(user.permission_overrides?.deny) ? user.permission_overrides!.deny : []) if (isPermissionKey(value)) base.delete(value);
  return [...base];
}

export function isPermissionKey(value: unknown): value is PermissionKey {
  return typeof value === "string" && (permissionKeys as readonly string[]).includes(value);
}

export function validatePermissions(values: unknown): PermissionKey[] {
  if (!Array.isArray(values)) return [];
  const unique = new Set<PermissionKey>();
  for (const value of values) {
    if (!isPermissionKey(value)) throw new Error(`Unknown permission: ${String(value)}`);
    unique.add(value);
  }
  return Array.from(unique);
}


export const MASTER_ROLE_NAME = "Master";

export type RoleUpdateIntent = {
  /** Name currently stored for the role. Never trust the incoming name here. */
  currentName: string;
  nextName?: string;
  status?: string;
  permissions?: PermissionKey[];
};

/**
 * Decides whether a role update may be applied.
 *
 * The Master checks deliberately key off `currentName`, not `nextName`.
 * Keying off the submitted name lets a caller rename Master to anything else in
 * the same request and thereby skip every protection below.
 *
 * Returns null when the update is allowed, or an error message when it is not.
 */
export function roleUpdateRejection(intent: RoleUpdateIntent): string | null {
  const submittedName = intent.nextName?.trim();
  const nextName = submittedName || intent.currentName;

  if (intent.currentName === MASTER_ROLE_NAME) {
    // Compare the trimmed submitted name directly. Falling back to currentName
    // here would let a whitespace-only name slip through and blank the role.
    if (intent.nextName !== undefined && submittedName !== MASTER_ROLE_NAME) {
      return "لا يمكن تغيير اسم دور Master";
    }
    if (intent.status === "inactive") {
      return "لا يمكن إيقاف دور Master";
    }
    if (intent.permissions) {
      const missing = masterProtectedPermissions.filter((key) => !intent.permissions!.includes(key));
      if (missing.length) return "لا يمكن إزالة صلاحيات الإدارة الأساسية من دور Master";
    }
  } else if (submittedName === MASTER_ROLE_NAME) {
    // Renaming a role to "Master" would grant it every permission via the
    // role-name lookup, so the name is reserved for the built-in role.
    return "اسم Master محجوز ولا يمكن نقله إلى دور آخر";
  }

  if (intent.permissions && nextName !== MASTER_ROLE_NAME && intent.permissions.includes("users.resetAllPasswords")) {
    return "صلاحية إعادة تعيين كل كلمات المرور محمية لدور Master فقط";
  }

  return null;
}

/** True when the name is reserved for the built-in Master role. */
export function isReservedRoleName(name: string): boolean {
  return name.trim() === MASTER_ROLE_NAME;
}
