import { useLayoutEffect, useRef, useState } from 'react';

/**
 * Editor da letra de um canto, uma linha por verso.
 * Enter divide a linha, Backspace no início junta com a de cima, Delete no fim
 * junta com a de baixo; linha em branco separa estrofe e refrão; N (ou Ctrl+B)
 * deixa o verso em negrito (refrão).
 */
export default function EditorLetra({ linhas, onChange, disabled }) {
  const campos = useRef([]);
  const [foco, setFoco] = useState(null);

  useLayoutEffect(() => {
    if (!foco) return;
    const campo = campos.current[foco.i];
    if (campo) {
      campo.focus();
      campo.setSelectionRange(foco.pos, foco.pos);
    }
  }, [foco]);

  const trocar = (inicio, quantas, ...novas) => {
    const copia = [...linhas];
    copia.splice(inicio, quantas, ...novas);
    onChange(copia);
  };

  const alternarNegrito = (i) => trocar(i, 1, { ...linhas[i], bold: !linhas[i].bold });

  const teclar = (e, i) => {
    const { selectionStart: ini, selectionEnd: fim } = e.currentTarget;
    const linha = linhas[i];
    if (e.key === 'Enter') {
      e.preventDefault();
      trocar(i, 1, { ...linha, texto: linha.texto.slice(0, ini) }, { ...linha, texto: linha.texto.slice(fim) });
      setFoco({ i: i + 1, pos: 0 });
    } else if (e.key === 'Backspace' && ini === 0 && fim === 0 && i > 0) {
      e.preventDefault();
      const anterior = linhas[i - 1];
      trocar(i - 1, 2, { bold: anterior.texto ? anterior.bold : linha.bold, texto: anterior.texto + linha.texto });
      setFoco({ i: i - 1, pos: anterior.texto.length });
    } else if (e.key === 'Delete' && ini === linha.texto.length && fim === ini && i < linhas.length - 1) {
      e.preventDefault();
      const seguinte = linhas[i + 1];
      trocar(i, 2, { bold: linha.texto ? linha.bold : seguinte.bold, texto: linha.texto + seguinte.texto });
      setFoco({ i, pos: linha.texto.length });
    } else if (e.key === 'ArrowUp' && i > 0) {
      e.preventDefault();
      setFoco({ i: i - 1, pos: Math.min(ini, linhas[i - 1].texto.length) });
    } else if (e.key === 'ArrowDown' && i < linhas.length - 1) {
      e.preventDefault();
      setFoco({ i: i + 1, pos: Math.min(ini, linhas[i + 1].texto.length) });
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      alternarNegrito(i);
    }
  };

  return (
    <div className="editor-letra">
      <p className="editor-ajuda">
        Um verso por linha · <kbd>Enter</kbd> nova linha · <kbd>Backspace</kbd> no início junta com a de cima ·
        linha em branco separa estrofe e refrão · <strong>N</strong> ou <kbd>Ctrl</kbd>+<kbd>B</kbd> negrito (refrão)
      </p>
      {linhas.map((linha, i) => {
        const vazia = !linha.texto.trim();
        return (
          <div key={i} className={`editor-linha${vazia ? ' editor-linha-vazia' : ''}`}>
            <button
              type="button"
              className={`editor-negrito${linha.bold ? ' ativo' : ''}`}
              onClick={() => alternarNegrito(i)}
              aria-pressed={linha.bold}
              title="Negrito: refrão (Ctrl+B)"
              disabled={disabled || vazia}
            >
              N
            </button>
            <input
              ref={(el) => { campos.current[i] = el; }}
              type="text"
              value={linha.texto}
              className={linha.bold && !vazia ? 'previa-negrito' : ''}
              placeholder={vazia ? 'linha em branco — separa estrofe e refrão' : ''}
              onChange={(e) => trocar(i, 1, { ...linha, texto: e.target.value })}
              onKeyDown={(e) => teclar(e, i)}
              disabled={disabled}
              aria-label={`Verso ${i + 1}`}
            />
          </div>
        );
      })}
    </div>
  );
}
