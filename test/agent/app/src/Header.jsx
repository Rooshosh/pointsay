import Button from './Button.jsx';
import { links } from './data/site.js';

export default function Header() {
  return (
    <header className="header">
      <a className="logo" href="#top">
        Harbour Cycles
      </a>
      <nav>
        {links.map(link => (
          <a key={link.to} href={link.to}>
            {link.text}
          </a>
        ))}
      </nav>
      <Button>Book a repair</Button>
    </header>
  );
}
