// Small hand-drawn icon set (24px grid, 1.75 stroke) so we don't add an icon dependency.
const P = {
  home: 'M4 11.5 12 5l8 6.5M6 10v9h12v-9',
  files: 'M8 3h7l4 4v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm7 0v4h4M9.5 12h6M9.5 15.5h6',
  camera: 'M4 8h3l1.5-2.5h7L17 8h3v11H4V8Zm8 9a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',
  upload: 'M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 15v4h14v-4',
  check: 'M5 12.5 10 17l9-10',
  x: 'M6 6l12 12M18 6 6 18',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Zm4 4h4',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Zm4.6-1.9L20 20',
  trash: 'M4.5 7h15M10 4h4M6.5 7l1 13h9l1-13M10 11v5M14 11v5',
  users:
    'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6 9c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5M16 4.5a3.5 3.5 0 0 1 0 6.5m2.5 3.7c1.6.8 2.5 2.4 2.5 5.3',
  ledger: 'M5 4h14v16H5zM9 4v16M12 8h4M12 12h4M12 16h3',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.3l2-1.6-2-3.4-2.4 1a7.5 7.5 0 0 0-2.2-1.3L14.4 3h-4l-.4 2.4A7.5 7.5 0 0 0 7.9 6.7l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.6l-2 1.6 2 3.4 2.4-1a7.5 7.5 0 0 0 2.2 1.3l.4 2.4h4l.4-2.4a7.5 7.5 0 0 0 2.2-1.3l2.4 1 2-3.4-2-1.6c.1-.4.1-.9.1-1.3Z',
  ask: 'M4 5h16v11H9l-5 4V5Zm6.2 3.6a2 2 0 1 1 2.6 1.9c-.5.2-.8.6-.8 1.1v.4m0 2.2v.1',
  stamp: 'M9 4h6l-1 6h2.5a2.5 2.5 0 0 1 2.5 2.5V15H5v-2.5A2.5 2.5 0 0 1 7.5 10H10L9 4Zm-4 15h14',
  logout: 'M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10',
  chevronDown: 'M6 9l6 6 6-6',
  chevronRight: 'M9 6l6 6-6 6',
  chevronLeft: 'M15 6l-6 6 6 6',
  plus: 'M12 5v14M5 12h14',
  download: 'M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14',
  restore: 'M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5',
  share:
    'M16 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM8 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8 7a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-5.4-8.5 2.8 1.8m0-6.6-2.8 1.8',
  comment: 'M5 5h14v10h-7l-4 4v-4H5V5Z',
  clock: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm0-12v4.5l3 2',
  filter: 'M4 6h16M7 12h10M10 18h4',
  mail: 'M4 6h16v12H4V6Zm0 1 8 6 8-6',
  copy: 'M9 9h10v11H9V9ZM5 15V4h10',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Zm9.5 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  alert: 'M12 4 2.8 19h18.4L12 4Zm0 6v4m0 2.6v.1',
  refresh: 'M19 12a7 7 0 1 1-2-4.9M19 4v4h-4',
  send: 'M4 12 20 4l-6 16-2.5-6.5L4 12Zm7.5 1.5L20 4',
  arrowLeft: 'M19 12H5m0 0 6-6m-6 6 6 6',
  pdf: 'M8 3h7l4 4v14H5V3h3Zm7 0v4h4M8 13h1.5a1.5 1.5 0 0 1 0 3H8v-3Zm0 3v2m5-5v5h1a2 2 0 0 0 2-2v-1a2 2 0 0 0-2-2h-1Z',
  image: 'M4 5h16v14H4V5Zm0 11 4.5-4.5 4 4 2.5-2.5L20 18M15.5 9.5h.1',
  box: 'M4 8l8-4 8 4v8l-8 4-8-4V8Zm0 0 8 4 8-4M12 12v8',
  lock: 'M6 11h12v9H6v-9Zm2.5 0V8a3.5 3.5 0 0 1 7 0v3',
  edit: 'M4 20h4L19 9l-4-4L4 16v4Zm9-13 4 4',
  more: 'M5 12h.1M12 12h.1M19 12h.1',
};
export function Icon({ name, size = 20, className = '', strokeWidth = 1.75, title }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
    >
      {title && <title>{title}</title>}
      <path d={P[name]} />
    </svg>
  );
}
