import React, { useState } from 'react';
import { AnimatePresence, LazyMotion, m, useReducedMotion } from 'motion/react';
import { Drawer } from 'vaul';
import { Check } from 'lucide-react';
import { normalizeCarteira, uniqueCarteiras } from '../services/supabase';
import { useOverlayBack } from '../services/nativeUi';

const loadMotionFeatures = () => import('./motionFeatures').then((mod) => mod.domAnimation);

interface CarteiraPickerProps {
  selected: string[];
  options: string[];
  onChange: (next: string[]) => void;
}

export const CarteiraPicker: React.FC<CarteiraPickerProps> = ({ selected, options, onChange }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const reduceMotion = useReducedMotion();
  const choices = uniqueCarteiras([...options, ...selected]);
  const visible = choices.filter((zona) => zona.toLowerCase().includes(query.trim().toLowerCase()));

  useOverlayBack(open, () => setOpen(false));

  const isSelected = (zona: string) =>
    selected.some((item) => normalizeCarteira(item).toLowerCase() === normalizeCarteira(zona).toLowerCase());

  const toggle = (zona: string) => {
    if (isSelected(zona)) {
      onChange(selected.filter((item) => normalizeCarteira(item).toLowerCase() !== normalizeCarteira(zona).toLowerCase()));
      return;
    }
    onChange(uniqueCarteiras([...selected, zona]));
  };

  const addQuery = () => {
    const zona = normalizeCarteira(query);
    if (!zona) return;
    if (!isSelected(zona)) onChange(uniqueCarteiras([...selected, zona]));
    setQuery('');
  };

  const chipTransition = reduceMotion
    ? { duration: 0 }
    : { duration: 0.22, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <LazyMotion features={loadMotionFeatures} strict>
      <div className="form-group">
        <label className="form-label">Carteiras que este vendedor atende</label>
        <p className="text-xs text-secondary" style={{ marginBottom: '8px', textAlign: 'left' }}>
          O vendedor só consegue pesquisar clientes cuja zona está marcada aqui. O nome precisa ser igual ao da planilha.
        </p>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => setOpen(true)}
          style={{ width: '100%' }}
        >
          {selected.length === 0 ? 'Escolher carteiras' : `Escolher carteiras (${selected.length})`}
        </button>

        <div className="carteira-chips">
          <AnimatePresence initial={false}>
            {selected.map((zona) => (
              <m.button
                key={zona}
                type="button"
                className="carteira-chip"
                initial={reduceMotion ? false : { opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={reduceMotion ? undefined : { opacity: 0, scale: 0.96 }}
                transition={chipTransition}
                onClick={() => toggle(zona)}
              >
                {zona}
              </m.button>
            ))}
          </AnimatePresence>
        </div>

        <Drawer.Root
          open={open}
          onOpenChange={setOpen}
          shouldScaleBackground={false}
          handleOnly
          fixed
          autoFocus={false}
        >
          <Drawer.Portal>
            <Drawer.Overlay className="carteira-overlay" />
            <Drawer.Content className="carteira-sheet">
              <Drawer.Handle className="carteira-handle" />
              <Drawer.Title className="carteira-title">Carteiras</Drawer.Title>
              <Drawer.Description className="text-xs text-secondary">
                Marque as zonas deste vendedor. A busca também cria um nome novo.
              </Drawer.Description>

              <div className="carteira-add">
                <input
                  type="text"
                  className="input-field"
                  placeholder="Buscar ou criar carteira"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      addQuery();
                    }
                  }}
                />
                <button type="button" className="btn btn-secondary carteira-add-btn" onClick={addQuery}>
                  Adicionar
                </button>
              </div>

              <div className="carteira-list">
                {visible.length === 0 ? (
                  <p className="text-xs text-muted" style={{ textAlign: 'left', margin: '8px 0' }}>
                    {choices.length === 0
                      ? 'Nenhuma zona importada ainda. Digite o nome da carteira para reservar.'
                      : 'Nenhuma carteira com esse nome. Use Adicionar para criar.'}
                  </p>
                ) : (
                  visible.map((zona) => {
                    const active = isSelected(zona);
                    return (
                      <label key={zona} className={`carteira-option${active ? ' is-selected' : ''}`}>
                        <input
                          type="checkbox"
                          checked={active}
                          onChange={() => toggle(zona)}
                        />
                        <span>{zona}</span>
                        {active && <Check size={16} aria-hidden />}
                      </label>
                    );
                  })
                )}
              </div>

              <button type="button" className="btn btn-primary" onClick={() => setOpen(false)} style={{ marginTop: '12px' }}>
                Concluir
              </button>
            </Drawer.Content>
          </Drawer.Portal>
        </Drawer.Root>
      </div>
    </LazyMotion>
  );
};
