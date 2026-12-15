import React from 'react';

export const SkeletonList: React.FC<{ rows?: number; height?: number }> = ({ rows = 4, height = 56 }) => (
  <div role="status" aria-label="Carregando" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
    {Array.from({ length: rows }, (_, index) => (
      <div key={index} className="skeleton" style={{ height }} />
    ))}
  </div>
);
