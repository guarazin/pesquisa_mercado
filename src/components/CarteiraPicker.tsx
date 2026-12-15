import React, { useState } from 'react';
import { normalizeCarteira, uniqueCarteiras } from '../services/supabase';

interface CarteiraPickerProps {
  selected: string[];
  options: string[];
  onChange: (next: string[]) => void;
}

export const CarteiraPicker: React.FC<CarteiraPickerProps> = ({ selected, options, onChange }) => {
  const [draft, setDraft] = useState('');
  const choices = uniqueCarteiras([...options, ...selected]);

  const isSelected = (zona: string) =>
    selected.some((item) => normalizeCarteira(item).toLowerCase() === normalizeCarteira(zona).toLowerCase());

  const toggle = (zona: string) => {
    if (isSelected(zona)) {
      onChange(selected.filter((item) => normalizeCarteira(item).toLowerCase() !== normalizeCarteira(zona).toLowerCase()));
      return;
    }
    onChange(uniqueCarteiras([...selected, zona]));
  };

  const addDraft = () => {
    const zona = normalizeCarteira(draft);
    if (!zona) return;
    onChange(uniqueCarteiras([...selected, zona]));
    setDraft('');
  };

  return (
    <div className="form-group">
      <label className="form-label">Carteiras que este vendedor atende</label>
      <p className="text-xs text-secondary" style={{ marginBottom: '8px', textAlign: 'left' }}>
        O vendedor só consegue pesquisar clientes cuja zona está marcada aqui. O nome precisa ser igual ao da planilha.
      </p>
      {choices.length > 0 ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
          {choices.map((zona) => (
            <label
              key={zona}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 10px',
                borderRadius: 'var(--border-radius-full)',
                border: '1px solid var(--border-color)',
                backgroundColor: isSelected(zona) ? 'rgba(16, 185, 129, 0.12)' : 'var(--bg-secondary)',
                cursor: 'pointer',
                fontSize: '0.8rem',
                fontWeight: 600
              }}
            >
              <input
                type="checkbox"
                checked={isSelected(zona)}
                onChange={() => toggle(zona)}
                style={{ accentColor: 'var(--primary)' }}
              />
              {zona}
            </label>
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted" style={{ marginBottom: '10px', textAlign: 'left' }}>
          Nenhuma zona importada ainda. Digite o nome da carteira para reservar.
        </p>
      )}
      <div style={{ display: 'flex', gap: '8px' }}>
        <input
          type="text"
          className="input-field"
          placeholder="Nome da carteira"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              addDraft();
            }
          }}
          style={{ height: '42px' }}
        />
        <button type="button" className="btn btn-secondary" style={{ width: 'auto', minHeight: '42px' }} onClick={addDraft}>
          Adicionar
        </button>
      </div>
    </div>
  );
};
