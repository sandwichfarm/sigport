import type { DetailedHTMLProps, HTMLAttributes } from 'react';

type SigportAttributes = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & {
  theme?: string;
  include?: string;
  exclude?: string;
  'app-name'?: string;
  'snap-id'?: string;
  bare?: string;
  class?: string;
};

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'sigport-signin': SigportAttributes;
      'sigport-button': SigportAttributes;
    }
  }
}
