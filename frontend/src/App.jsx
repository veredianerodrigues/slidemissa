import GerarMissa from './components/GerarMissa';
import './App.css';

function App() {
  return (
    <div className="app">
      <header className="app-header">
        <h1>Gerador de Slides da Missa</h1>
        <p>Gera a apresentação a partir do arquivo de cantos padronizado e do modelo da missa</p>
      </header>

      <main className="app-content">
        <GerarMissa />
      </main>

      <footer className="app-footer">
        <p>Slide Missa © 2024 — Versão Web</p>
      </footer>
    </div>
  );
}

export default App;
