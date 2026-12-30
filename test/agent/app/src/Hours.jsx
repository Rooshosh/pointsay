import Section from './Section.jsx';
import { hours } from './data/site.js';

export default function Hours() {
  return (
    <Section id="hours" title="When we are here">
      <table>
        <tbody>
          {hours.map(([day, time]) => (
            <tr key={day}>
              <th>{day}</th>
              <td>{time}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}
