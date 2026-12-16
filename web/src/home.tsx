import { createRoot } from 'react-dom/client';
import './shared/fonts.ts';
import './shared/base.css';
import './home.css';

function Home() {
  return (
    <main className="home">
      <div className="home-the"><i />The<i /></div>
      <h1>Traitors</h1>
      <nav>
        <a href="/display">The TV</a>
        <a href="/admin">The facilitator</a>
      </nav>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<Home />);
