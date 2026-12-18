// Who can see what. The page, the sidebar and both API routes all ask these helpers, so the rules live in one place.
import { DEPT_META, type Dept } from './kpis';
import type { Role } from './roles';
import type { DqIssue } from './types';
import { VIEWS, type ViewKey } from './views';

type Access = { label: string; views: readonly ViewKey[]; records: readonly Dept[]; run: boolean };
const ALL_VIEWS = VIEWS.map(v => v.key);

export const ACCESS: Record<Role, Access> = {
  admin:      { label: 'Super admin',           views: ALL_VIEWS,    records: ['sales', 'delivery', 'people'], run: true },
  leadership: { label: 'Leadership',            views: ALL_VIEWS,    records: ['sales', 'delivery'],           run: false },
  sales:      { label: 'Sales lead',            views: ['sales'],    records: ['sales'],                       run: false },
  delivery:   { label: 'Project Delivery lead', views: ['delivery'], records: ['delivery'],                    run: false },
  people:     { label: 'People Ops lead',       views: ['people'],   records: ['people'],                      run: false },
};

export const canView = (r: Role, v: ViewKey) => ACCESS[r].views.includes(v);
export const homeView = (r: Role): ViewKey => ACCESS[r].views[0];
export const canSeeRecords = (r: Role, d: Dept) => ACCESS[r].records.includes(d);
export const canRun = (r: Role) => ACCESS[r].run;
export const seesWholeReport = (r: Role) => ACCESS[r].views.length === ALL_VIEWS.length;
export const deptOfSource = (s: 'sales' | 'projects' | 'people'): Dept => (s === 'projects' ? 'delivery' : s);

/** Who can answer a question the report asks. Company-wide ones (like the currency) only an admin;
 *  a department's own questions also its lead, who knows that data best. Leadership reads only. */
export function canAnswer(r: Role, department: string): boolean {
  if (r === 'admin') return true;
  const own = (['sales', 'delivery', 'people'] as Dept[]).find(d => d === r);
  return !!own && DEPT_META[own].label === department;
}
export const whoCanAnswer = (department: string) => department === 'All departments' ? 'an admin' : `the ${department} lead or an admin`;

/** Data quality issues name records, so they follow the same rules as the records themselves. */
export function visibleIssues(r: Role, dq: DqIssue[]): DqIssue[] {
  const depts = (['sales', 'delivery', 'people'] as Dept[]).filter(d => canView(r, d));
  return dq.filter(i => {
    const d = depts.find(x => DEPT_META[x].label === i.department);
    if (!seesWholeReport(r) && !d) return false;
    return !d || i.record_id === '-' || canSeeRecords(r, d);
  });
}
