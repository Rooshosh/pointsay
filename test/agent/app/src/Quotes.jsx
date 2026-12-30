import Section from './Section.jsx';
import { quotes } from './data/people.js';

export default function Quotes() {
  return (
    <Section id="quotes" title="What people say">
      <div className="grid three">
        {quotes.map(quote => (
          <figure key={quote.id} className="card quote">
            <blockquote>{quote.text}</blockquote>
            <figcaption>{quote.who}</figcaption>
          </figure>
        ))}
      </div>
    </Section>
  );
}
