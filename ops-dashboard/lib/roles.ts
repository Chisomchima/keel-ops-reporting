// Kept tiny and dependency-free: the middleware imports it too.
export const ROLES = ['admin', 'leadership', 'sales', 'delivery', 'people'] as const;
export type Role = typeof ROLES[number];
export const isRole = (r: unknown): r is Role => typeof r === 'string' && (ROLES as readonly string[]).includes(r);
