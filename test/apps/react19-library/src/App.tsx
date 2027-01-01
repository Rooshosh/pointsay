import Chip from '@mui/material/Chip';
import { Order } from './Order';
import { Button } from './ui/button';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';

export function App() {
  return (
    <main>
      <h1>Menu today</h1>
      <Tabs defaultValue="lunch">
        <TabsList className="times">
          <TabsTrigger value="lunch" className="lunch">Lunch</TabsTrigger>
          <TabsTrigger value="dinner">Dinner</TabsTrigger>
        </TabsList>
      </Tabs>
      <Chip className="new" label="New" />
      <Order dish="Soup" />
      <Order dish="Fish" />
      <Button asChild>
        <a className="book" href="#book">Book a table</a>
      </Button>
    </main>
  );
}
