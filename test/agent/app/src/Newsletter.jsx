import Button from './Button.jsx';
import Section from './Section.jsx';

export default function Newsletter() {
  return (
    <Section id="news" title="Four letters a year">
      <form className="row" onSubmit={event => event.preventDefault()}>
        <input className="field" type="email" aria-label="Email" placeholder="you@example.com" />
        <Button>Sign up</Button>
      </form>
    </Section>
  );
}
