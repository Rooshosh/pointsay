import Button from './Button.jsx';
import Section from './Section.jsx';
import { services } from './data/services.js';

export default function Services() {
  return (
    <Section id="services" title="What we do">
      <div className="grid three">
        {services.map(service => (
          <article key={service.id} className="card">
            <h3>{service.name}</h3>
            <p>{service.about}</p>
            <div className="between">
              <span className="price">€{service.price}</span>
              <Button>Choose</Button>
            </div>
          </article>
        ))}
      </div>
    </Section>
  );
}
