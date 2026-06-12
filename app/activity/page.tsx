'use client';

import PlaceholderPage from '@/components/PlaceholderPage';

export default function ActivityPage() {
  return (
    <PlaceholderPage
      active="activity"
      eyebrow="Audit Trail"
      title="Activity Log"
      description="A complete, time-stamped record of every submittal, revision, review and status decision across the platform — the structured audit trail the manual workflow never had."
      icon={<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />}
      features={[
        { title: 'Full review history', description: 'Who reviewed what, when, and the status code issued — preserved per revision.' },
        { title: 'Comment resolution trail', description: 'Track which comments were raised, addressed, or carried over between revisions.' },
        { title: 'Engineer ownership', description: 'See the Responsible Engineer who owned each package across its lifecycle.' },
        { title: 'Filterable timeline', description: 'Filter by project, equipment type, vendor, or date range.' },
      ]}
    />
  );
}
