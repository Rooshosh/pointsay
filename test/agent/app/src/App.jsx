import Header from './Header.jsx';
import Hero from './Hero.jsx';
import Services from './Services.jsx';
import Bikes from './Bikes.jsx';
import Quotes from './Quotes.jsx';
import Team from './Team.jsx';
import Hours from './Hours.jsx';
import Newsletter from './Newsletter.jsx';
import Footer from './Footer.jsx';

export default function App() {
  return (
    <>
      <Header />
      <main>
        <Hero />
        <Services />
        <Bikes />
        <Quotes />
        <Team />
        <Hours />
        <Newsletter />
      </main>
      <Footer />
    </>
  );
}
