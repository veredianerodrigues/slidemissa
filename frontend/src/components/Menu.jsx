import { useEffect, useRef, useState } from 'react';
import './Menu.css';

const ITENS = [
  { hash: '#', pagina: 'gerar', texto: 'Gerar slides' },
  { hash: '#ajuda', pagina: 'ajuda', texto: 'Ajuda e sobre' },
];

export default function Menu({ pagina }) {
  const [aberto, setAberto] = useState(false);
  const menu = useRef(null);
  const botao = useRef(null);

  useEffect(() => {
    if (!aberto) return;
    const clicarFora = (e) => { if (!menu.current?.contains(e.target)) setAberto(false); };
    const teclar = (e) => {
      if (e.key !== 'Escape') return;
      setAberto(false);
      botao.current?.focus();
    };
    document.addEventListener('mousedown', clicarFora);
    document.addEventListener('keydown', teclar);
    return () => {
      document.removeEventListener('mousedown', clicarFora);
      document.removeEventListener('keydown', teclar);
    };
  }, [aberto]);

  return (
    <nav className="menu" ref={menu} aria-label="Menu principal">
      <button
        type="button"
        className="menu-botao"
        ref={botao}
        aria-label={aberto ? 'Fechar menu' : 'Abrir menu'}
        aria-expanded={aberto}
        aria-controls="menu-itens"
        onClick={() => setAberto((v) => !v)}
      >
        <span />
        <span />
        <span />
      </button>
      <ul id="menu-itens" className="menu-itens" hidden={!aberto}>
        {ITENS.map((item) => (
          <li key={item.pagina}>
            <a href={item.hash} aria-current={item.pagina === pagina ? 'page' : undefined} onClick={() => setAberto(false)}>
              {item.texto}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
