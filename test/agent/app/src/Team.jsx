import Section from './Section.jsx';
import { team } from './data/people.js';

export default function Team() {
  return (
    <Section id="team" title="Who we are">
      <div className="grid four">
        {team.map(person => (
          <div key={person.name} className="person">
            <div className={person.guest ? 'face guest' : 'face'} style={{ background: person.colour }}>
              {person.name[0]}
            </div>
            <h3>{person.name}</h3>
            <p>{person.role}</p>
          </div>
        ))}
      </div>
    </Section>
  );
}
