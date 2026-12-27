import { useState } from 'react';
import { Card } from './Card';

type Dish = { name: string; price: number };
const dishes: Dish[] = [{ name: 'Soup', price: 90 }, { name: 'Fish', price: 180 }];

export function App() {
  const [count, setCount] = useState(0);
  return (
    <main>
      <h1>Menu today</h1>
      <button className="add" onClick={() => setCount(count + 1)}>
        Ordered {count}
      </button>
      {dishes.map(dish => (
        <Card key={dish.name} title={dish.name}>
          <p className="price">{dish.price} kr</p>
        </Card>
      ))}
    </main>
  );
}
