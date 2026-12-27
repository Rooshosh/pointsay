import { Card } from '../components/Card';
import { Order } from '../components/Order';

const dishes = [{ name: 'Soup', price: 90 }, { name: 'Fish', price: 180 }];

export default function Page() {
  return (
    <main>
      <h1>Menu today</h1>
      <Order />
      {dishes.map(dish => (
        <Card key={dish.name} title={dish.name}>
          <p className="price">{dish.price} kr</p>
        </Card>
      ))}
    </main>
  );
}
