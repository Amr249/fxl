'use client';

import { useState } from 'react';
import { Button } from '@/ui';

export function PrintNow({ label }: { label: string }) {
  return <Button type="button" variant="primary" size="sm" icon="download" onClick={() => window.print()}>{label}</Button>;
}

export function CopyText({ text, label, done }: { text: string; label: string; done: string }) {
  const [ok, setOk] = useState(false);
  return (
    <Button type="button" variant="outline" size="sm" icon={ok ? 'check' : 'document'}
      onClick={async () => { try { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 2000); } catch { /* clipboard blocked */ } }}>
      {ok ? done : label}
    </Button>
  );
}
