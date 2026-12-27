'use client';
import { useState } from 'react';

export function Order() {
  const [count, setCount] = useState(0);
  return (
    <button className="add" onClick={() => setCount(count + 1)}>
      Ordered {count}
    </button>
  );
}
