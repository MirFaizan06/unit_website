import { Outlet, ScrollRestoration, useLocation, type Location } from 'react-router';

// The first page of a visit has no key of its own, so without this it would open
// as far down as the last page that was opened from its address.
const scrollKey = ({ key, pathname }: Location) => (key === 'default' ? pathname : key);

/** Enter animation only, so a new page is never held back by the old one leaving. */
export function PageTransition() {
  const { pathname } = useLocation();
  return (
    <>
      <div key={pathname} className="page-enter">
        <Outlet />
      </div>
      {/* A new page starts at the top, and going back returns to the same place. */}
      <ScrollRestoration getKey={scrollKey} />
    </>
  );
}
