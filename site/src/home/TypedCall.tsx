'use client';
import type { ReactNode } from 'react';

import './home.css';

interface WordProps {
  readonly x: number;
  readonly y: number;
  readonly size?: 13 | 16;
  readonly tone?: 'call' | 'comment' | 'error' | 'keyword' | 'number';
  readonly text: string;
}

/** `textLength` keeps every word on a 0.6em grid, whatever the monospace font. */
function Word({ x, y, size = 16, tone, text }: WordProps): ReactNode {
  return (
    <text
      className={tone}
      x={x}
      y={y}
      fontSize={size}
      textLength={Math.round(text.length * size * 6) / 10}>
      {text}
    </text>
  );
}

export function TypedCall(): ReactNode {
  return (
    <svg
      className="home-typed-call"
      viewBox="0 0 440 164"
      role="img"
      aria-label="TypeScript reports the missing count param of t.checkout.cart.items(), and accepts it once passed">
      <rect className="panel" x=".5" y=".5" width="439" height="163" rx="10" />
      <g className="buttons">
        <circle cx="22" cy="20" r="5" />
        <circle cx="40" cy="20" r="5" />
        <circle cx="58" cy="20" r="5" />
      </g>
      <Word x={32} y={62} tone="keyword" text="const" />
      <Word x={89.6} y={62} text="t" />
      <Word x={108.8} y={62} text="=" />
      <Word x={128} y={62} tone="keyword" text="await" />
      <Word x={185.6} y={62} text="parla." />
      <Word x={243.2} y={62} tone="call" text="load" />
      <Word x={281.6} y={62} text="([checkout]);" />
      <g className="line">
        <Word x={32} y={94} text="t.checkout.cart." />
        <Word x={185.6} y={94} tone="call" text="items" />
        <Word x={233.6} y={94} text="(" />
        <Word x={243.2} y={94} text="{" />
        <Word x={262.4} y={94} text="count:" />
        <Word x={329.6} y={94} tone="number" text="3" />
        <Word x={348.8} y={94} text="}" />
        <g className="tail">
          <rect className="cover-up" x="243.2" y="78" width="124.8" height="22" />
          <Word x={243.2} y={94} text=");" />
          <rect className="caret" x="243.2" y="79" width="2" height="20" />
        </g>
        <g className="done">
          <Word x={32} y={126} tone="comment" text="//" />
          <Word x={60.8} y={126} tone="comment" text='"3' />
          <Word x={89.6} y={126} tone="comment" text='items"' />
        </g>
        <g className="typing">
          <rect className="cover-up" x="32" y="78" width="230.4" height="22" />
          <rect className="cursor" x="32" y="79" width="2" height="20" />
        </g>
        <g className="failure">
          <path
            className="squiggle"
            d="M185.6 102l3 -3l3 3l3 -3l3 3l3 -3l3 3l3 -3l3 3l3 -3l3 3l3 -3l3 3l3 -3l3 3l3 -3l3 3"
          />
          <rect className="hint" x="32" y="112" width="348" height="34" rx="6" />
          <Word x={46} y={133.5} size={13} tone="error" text="Expected" />
          <Word x={116.2} y={133.5} size={13} tone="error" text="1" />
          <Word x={131.8} y={133.5} size={13} tone="error" text="arguments," />
          <Word x={217.6} y={133.5} size={13} tone="error" text="but" />
          <Word x={248.8} y={133.5} size={13} tone="error" text="got" />
          <Word x={280} y={133.5} size={13} tone="error" text="0." />
          <Word x={303.4} y={133.5} size={13} tone="error" text="ts(2554)" />
        </g>
      </g>
      <rect className="border" x=".5" y=".5" width="439" height="163" rx="10" />
    </svg>
  );
}
