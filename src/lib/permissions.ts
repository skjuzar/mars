import type { UserRole } from "@/types/database";

export type AdminAccessMode = "full" | "custom";

export interface PermissionDefinition {
  key: string;
  label: string;
  group: "admin_pages" | "kpis";
}

export const ADMIN_PERMISSION_DEFS: PermissionDefinition[] = [
  { key: "admin:events", label: "Event Master", group: "admin_pages" },
  { key: "admin:members", label: "Members", group: "admin_pages" },
  {
    key: "admin:jaali_waitlist",
    label: "Sherullah: Jaali Seats & Waitlist",
    group: "admin_pages",
  },
  {
    key: "admin:phase3_seating",
    label: "Sherullah: Lailat-ul Qadr Seating",
    group: "admin_pages",
  },
  {
    key: "admin:allocation_simulator",
    label: "Sherullah: Allocation Simulator",
    group: "admin_pages",
  },
  {
    key: "admin:sherullah_email_queue",
    label: "Sherullah: Email Queue",
    group: "admin_pages",
  },
  { key: "kpi:seating", label: "KPI: Total Seating Capacity", group: "kpis" },
  { key: "kpi:members", label: "KPI: Total Members", group: "kpis" },
  {
    key: "kpi:sherullah_quota",
    label: "KPI: Sherullah Jaali Quota",
    group: "kpis",
  },
  {
    key: "kpi:sherullah_unsigned",
    label: "KPI: Sherullah Not Signed Up",
    group: "kpis",
  },
  {
    key: "kpi:lq_capacity",
    label: "KPI: Lailat-ul Qadr Capacity",
    group: "kpis",
  },
  {
    key: "kpi:rolling_attendance",
    label: "KPI: Rolling 5-Day Sign-up",
    group: "kpis",
  },
];

export const ALL_ADMIN_PERMISSION_KEYS = new Set(
  ADMIN_PERMISSION_DEFS.map((p) => p.key)
);

export const KPI_PERMISSION_KEYS = ADMIN_PERMISSION_DEFS.filter(
  (p) => p.group === "kpis"
).map((p) => p.key);

export function hasPermission(
  role: UserRole | undefined,
  accessMode: AdminAccessMode | undefined,
  permissions: string[] | undefined,
  requiredKey: string
): boolean {
  if (role === "super_admin") return true;
  if (role !== "admin") return false;
  if (accessMode !== "custom") return true;
  return Array.isArray(permissions) && permissions.includes(requiredKey);
}

export function hasAnyKpiPermission(
  role: UserRole | undefined,
  accessMode: AdminAccessMode | undefined,
  permissions: string[] | undefined
): boolean {
  if (role === "super_admin") return true;
  if (role !== "admin") return false;
  if (accessMode !== "custom") return true;
  return (
    Array.isArray(permissions) &&
    permissions.some((p) => p.startsWith("kpi:"))
  );
}

export function hasAnyAdminAccess(
  role: UserRole | undefined,
  accessMode: AdminAccessMode | undefined,
  permissions: string[] | undefined
): boolean {
  if (role === "super_admin") return true;
  if (role !== "admin") return false;
  if (accessMode !== "custom") return true;
  return Array.isArray(permissions) && permissions.length > 0;
}
