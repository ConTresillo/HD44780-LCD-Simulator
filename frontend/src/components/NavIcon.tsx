const PATHS = {
  pins: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4M9 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
  text: 'M5 7V5h14v2M12 5v14M9 19h6',
  controls: 'M5 4h5v5H5zM14 4h5v5h-5zM5 15h5v5H5zM14 15h5v5h-5z',
  guide: 'M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5v13',
  logs: 'M5 6h14M5 12h14M5 18h9',
  chat: 'M20 14a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z',
  account: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M5 20c.5-3.5 3.5-5 7-5s6.5 1.5 7 5',
};
export type NavIconName = keyof typeof PATHS;

export const NavIcon = ({ name }: { name: NavIconName }) => (
  <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
);
