import Button from './Button.jsx';
import Picture from './Picture.jsx';
import Section from './Section.jsx';
import { bikes } from './data/bikes.js';

export default function Bikes() {
  return (
    <Section id="bikes" title="Used bikes">
      <div className="grid four">
        {bikes.map(bike => (
          <article key={bike.id} className="card bike">
            <Picture name={bike.picture} />
            <span className="tag">{bike.tag}</span>
            <h3>{bike.name}</h3>
            <span className="price">€{bike.price}</span>
            <Button plain>Ask about it</Button>
          </article>
        ))}
      </div>
    </Section>
  );
}
