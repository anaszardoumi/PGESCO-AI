'use client';

import PlaceholderPage from '@/components/PlaceholderPage';

export default function SettingsPage() {
  return (
    <PlaceholderPage
      active="settings"
      eyebrow="Configuration"
      title="Settings"
      description="Configure departments, reviewer assignments, review templates, and the AI model strategy used for specialist and senior-engineer passes."
      icon={
        <>
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </>
      }
      features={[
        { title: 'Departments & disciplines', description: 'Manage Electrical, Civil, Mechanical and I&C review routing.' },
        { title: 'Reviewer assignment', description: 'Assign Responsible and Main Responsible Engineers per package.' },
        { title: 'AI model strategy', description: 'Tune which Claude models run the specialist and senior-engineer passes.' },
        { title: 'Review templates', description: 'Standardise comment phrasing and the formal cover-sheet output.' },
      ]}
    />
  );
}
