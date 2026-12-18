// The report is split into views (sidebar) and each view into tabs, so every page answers one question.
// Both live in the URL (?view=…&tab=…) next to the run id, so any page can be linked, bookmarked and
// opened in a new tab, and only the selected tab's data is fetched and rendered.

export type Tab = { key: string; label: string };

// Every department page has the same tabs, in the same order, so they read alike.
export const DEPT_TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'insights', label: 'Analysis' },
  { key: 'trends', label: 'Month by month' },
  { key: 'records', label: 'Records' },
  { key: 'quality', label: 'Data checks' },
] as const satisfies readonly Tab[];

export const VIEWS = [
  { key: 'overview', label: 'Overview', group: 'Report', tabs: [{ key: 'summary', label: 'Summary' }, { key: 'scorecard', label: 'Key numbers' }] },
  { key: 'sales', label: 'Sales', group: 'Departments', tabs: DEPT_TABS },
  { key: 'delivery', label: 'Project Delivery', group: 'Departments', tabs: DEPT_TABS },
  { key: 'people', label: 'People Operations', group: 'Departments', tabs: DEPT_TABS },
  { key: 'risks', label: 'Risks & actions', group: 'Insights', tabs: [{ key: 'risks', label: 'Things to watch' }, { key: 'actions', label: 'Suggested actions' }] },
  { key: 'quality', label: 'Data quality', group: 'Trust', tabs: [{ key: 'summary', label: 'Summary' }, { key: 'log', label: 'Every problem found' }] },
] as const satisfies readonly { key: string; label: string; group: string; tabs: readonly Tab[] }[];

export type ViewKey = typeof VIEWS[number]['key'];
export type DeptTab = typeof DEPT_TABS[number]['key'];

export const parseView = (v: string | undefined): ViewKey =>
  (VIEWS.some(x => x.key === v) ? v : 'overview') as ViewKey;

export const tabsOf = (view: ViewKey): readonly Tab[] => VIEWS.find(v => v.key === view)!.tabs;

/** The requested tab if this view has it, otherwise the view's first tab. */
export const parseTab = (view: ViewKey, t: string | undefined): string => {
  const tabs = tabsOf(view);
  return tabs.some(x => x.key === t) ? t! : tabs[0].key;
};

/** Link to a view and tab of a run. The first tab of a view is the default, so it is left out of the URL. */
export function viewHref(runId: string | undefined, view: ViewKey, tab?: string) {
  const q = new URLSearchParams();
  if (runId) q.set('run', runId);
  if (view !== 'overview') q.set('view', view);
  if (tab && tab !== tabsOf(view)[0].key) q.set('tab', tab);
  const s = q.toString();
  return s ? '/?' + s : '/';
}
