import React, { useId } from 'react';
import { DIAS_VISITA, normalizarDiaVisita } from '../services/agenda';

export const DiaVisitaCampo: React.FC<{ value: string; onChange: (next: string) => void; disabled?: boolean }> = ({ value, onChange, disabled }) => {
  const id = useId();
  const atual = normalizarDiaVisita(value);
  const naLista = !atual || DIAS_VISITA.some((dia) => dia.codigo === atual);
  return (
    <div className="form-group">
      <label className="form-label" htmlFor={id}>Dia de visita</label>
      <select id={id} className="input-field" value={atual} onChange={(event) => onChange(event.target.value)} disabled={disabled}>
        <option value="">Sem dia definido</option>
        {!naLista && <option value={atual}>{atual}</option>}
        {DIAS_VISITA.map((dia) => (
          <option key={dia.codigo} value={dia.codigo}>{dia.nome}</option>
        ))}
      </select>
    </div>
  );
};
