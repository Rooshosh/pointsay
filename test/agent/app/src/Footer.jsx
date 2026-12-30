import { columns, places } from './data/site.js';

export default function Footer() {
  return (
    <footer className="footer">
      <div className="grid three">
        {columns.map(column => (
          <div key={column.title} className={column.quiet ? 'column quiet' : 'column'}>
            <h4>{column.title}</h4>
            {column.links.map(link => (
              <a key={link} href="#top">
                {link}
              </a>
            ))}
          </div>
        ))}
      </div>
      <div className="between">
        <small className="legal">Harbour Cycles Ltd. Prices include VAT. Repairs carry a guarantee of six months.</small>
        <div className="places">
          {places.map(place => (
            <a key={place} className="place" href="#top" aria-label={place}>
              {place[0]}
            </a>
          ))}
        </div>
      </div>
    </footer>
  );
}
