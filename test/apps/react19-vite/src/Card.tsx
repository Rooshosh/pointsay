import type { ReactNode } from 'react';

export function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card" style={{ border: '1px solid', padding: 20 }}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}
