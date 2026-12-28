import React from 'react';

// Posição (%), tamanho (px), duração e atraso (s) de cada bolha. Atraso negativo: a tela já abre com bolhas subindo.
const BUBBLES = [
  [6, 14, 11, -2], [15, 8, 9, -6], [24, 22, 14, -9], [35, 10, 10, -4], [46, 16, 13, -11],
  [57, 8, 9, -1], [66, 20, 15, -7], [76, 11, 10, -8], [86, 17, 12, -3], [94, 9, 11, -5],
];

export const LoginBubbles: React.FC = () => (
  <div className="login-bubbles" aria-hidden="true">
    {BUBBLES.map(([left, size, duration, delay]) => (
      <span
        key={left}
        style={{ left: `${left}%`, width: size, height: size, animationDuration: `${duration}s`, animationDelay: `${delay}s` }}
      />
    ))}
  </div>
);

const Leaf: React.FC<{ x: number; y: number; angle: number; scale?: number }> = ({ x, y, angle, scale = 1 }) => (
  <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${scale})`}>
    <path className="leaf" d="M0-108C10-94 27-76 27-50C27-26 13-8 0 0C-13-8-27-26-27-50C-27-76-10-94 0-108Z" />
    <path className="vein" d="M0-94V-4M0-70Q8-74 13-83M0-70Q-8-74-13-83M0-50Q12-54 20-65M0-50Q-12-54-20-65M0-30Q12-34 21-46M0-30Q-12-34-21-46" />
  </g>
);

const Berry: React.FC<{ x: number; y: number; angle?: number }> = ({ x, y, angle = 0 }) => (
  <g transform={`translate(${x} ${y}) rotate(${angle})`}>
    <ellipse className="berry" rx="19" ry="21" />
    <path className="rib" d="M0-20C-13-9-13 9 0 20M0-20C-4-8-4 8 0 20M0-20C6-8 6 8 0 20M0-20C14-9 14 9 0 20" />
  </g>
);

export const GuaranaBranch: React.FC<{ side: 'left' | 'right' }> = ({ side }) => (
  <div className={`login-branch is-${side}`} aria-hidden="true">
    <svg viewBox="0 0 200 200">
      <g className="sway">
        <Leaf x={70} y={128} angle={-62} />
        <Leaf x={84} y={112} angle={-22} scale={1.05} />
        <Leaf x={108} y={118} angle={22} scale={0.95} />
        <Leaf x={122} y={138} angle={64} scale={0.85} />
      </g>
      <g className="sway is-slow">
        <Berry x={92} y={104} angle={-8} />
        <Berry x={68} y={128} angle={-24} />
        <Berry x={118} y={126} angle={18} />
        <Berry x={92} y={142} />
        <Berry x={56} y={160} angle={-14} />
        <Berry x={128} y={162} angle={12} />
        <Berry x={92} y={180} />
      </g>
    </svg>
  </div>
);

// A curva do copinho: verde, fio branco, fio vermelho e o fundo do formulário.
const CURVE = 'M0 46 L52 42 C112 36 130 4 200 4 C270 4 288 36 348 42 L400 46 V90 H0Z';

export const LabelEdge: React.FC = () => (
  <svg className="login-edge" viewBox="0 0 400 64" preserveAspectRatio="none" aria-hidden="true">
    <path d={CURVE} fill="var(--login-line)" />
    <path d={CURVE} fill="var(--brand-red)" transform="translate(0 5)" />
    <path d={CURVE} fill="var(--bg-secondary)" transform="translate(0 12)" />
  </svg>
);
