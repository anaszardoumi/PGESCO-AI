'use client';

import PlaceholderPage from '@/components/PlaceholderPage';

export default function StandardsPage() {
  return (
    <PlaceholderPage
      active="standards"
      eyebrow="Knowledge Base"
      title="Standards Library"
      description="A searchable reference of the IEEE, IEC, NFPA and ASTM standards the review engine applies — with the project-specific restrictions that override them, captured in one place instead of in engineers' heads."
      icon={<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />}
      features={[
        { title: 'Standards catalogue', description: 'IEEE C37.23/C37.24, IEC 62271/60076/60228/60502, IEC 62040/60896 and more, indexed by equipment type.' },
        { title: 'Project-specific overrides', description: 'Record restrictions like "±5% variation not accepted" so they are applied consistently across every review.' },
        { title: 'Clause-level traceability', description: 'Every AI comment links back to the exact standard clause it references.' },
        { title: 'Approved vendor lists', description: 'Track which vendors are pre-qualified per equipment class.' },
      ]}
    />
  );
}
