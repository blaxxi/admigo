import type { ReactElement } from "react";

export interface BrandGraphicProps {
  readonly className?: string;
}

export function AdmigoMark({ className }: BrandGraphicProps): ReactElement {
  return (
    <svg aria-hidden viewBox="0 0 32 32" className={className}>
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M14 4a12 12 0 0 1 8 3.06V4h8v24h-8v-3.06A12 12 0 1 1 14 4ZM10 10v12h12V10Z"
      />
    </svg>
  );
}

export function AdmigoWordmark({ className }: BrandGraphicProps): ReactElement {
  return (
    <svg aria-hidden data-brand viewBox="0 0 176 46" className={className}>
      <g fill="currentColor" fillRule="evenodd" transform="translate(0 8)">
        <path d="M12 4a12 12 0 0 1 8 3.06V4h8v24h-8v-3.06A12 12 0 1 1 12 4ZM8 10v12h12V10Z" />
        <g transform="translate(32 0)">
          <path d="M12 4a12 12 0 0 1 8 3.06V-8h8v36h-8v-3.06A12 12 0 1 1 12 4ZM8 10v12h12V10Z" />
        </g>
        <g transform="translate(64 0)">
          <path d="M0 4H28A12 12 0 0 1 40 16V28H32V10H24V28H16V10H8V28H0Z" />
        </g>
        <g transform="translate(108 0)">
          <path d="M0 4H8V28H0ZM0-8H8V0H0Z" />
        </g>
        <g transform="translate(120 0)">
          <path d="M12 4a12 12 0 0 1 8 3.06V4h8v24h-8v-3.06A12 12 0 1 1 12 4ZM8 10v12h12V10Z" />
          <path d="M20 26H28V30A8 8 0 0 1 20 38H4V32H20Z" />
        </g>
        <g transform="translate(152 0)">
          <path d="M12 4A12 12 0 1 1 12 28A12 12 0 1 1 12 4ZM6 10V22H18V10Z" />
        </g>
      </g>
    </svg>
  );
}
