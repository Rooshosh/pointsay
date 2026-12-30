import Button from './Button.jsx';

export default function Hero() {
  return (
    <section id="top" className="hero">
      <h1>Your bike, back by Friday</h1>
      <p className="lead">We repair, service and sell bicycles by the harbour. Bring yours in before ten and we call you the same day.</p>
      <div className="row">
        <Button>Book a repair</Button>
        <Button plain>See prices</Button>
      </div>
    </section>
  );
}
