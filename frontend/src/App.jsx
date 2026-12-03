import { useEffect, useState } from 'react';
import Ajuda from './components/Ajuda';
import GerarMissa from './components/GerarMissa';
import Menu from './components/Menu';
import './App.css';

const paginaAtual = () => (window.location.hash === '#ajuda' ? 'ajuda' : 'gerar');

function App() {
  const [pagina, setPagina] = useState(paginaAtual);

  useEffect(() => {
    const trocar = () => {
      setPagina(paginaAtual());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', trocar);
    return () => window.removeEventListener('hashchange', trocar);
  }, []);

  return (
    <div className="app">
      <header className="app-header">
        <Menu pagina={pagina} />
        <h1>Gerador de Slides da Missa</h1>
        <p>Gera a apresentação a partir do arquivo de cantos padronizado e do modelo da missa</p>
      </header>

      <main className="app-content">
        {/* Só escondido, para não perder os arquivos e edições ao abrir a ajuda */}
        <div hidden={pagina !== 'gerar'}>
          <GerarMissa />
        </div>
        {pagina === 'ajuda' && <Ajuda />}
      </main>

      <footer className="app-footer">
        <p>DAV WEB © 2026 - Versão 1.0</p>
      </footer>
    </div>
  );
}

export default App;
