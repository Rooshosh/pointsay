import { Button } from './ui/button';

export function Order({ dish }: { dish: string }) {
  return (
    <p>
      {dish} <Button className="order">Order</Button>
    </p>
  );
}
