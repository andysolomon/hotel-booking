import { Outlet, Link, useLocation } from 'react-router';
import { getAllRoutes } from './router-utils';

/**
 * App shell — SLDS for Salesforce parity.
 *
 * The whole subtree is wrapped in `.slds-scope`: SLDS 2.x styles bare classes
 * (`.slds-card`, `.slds-table`) but only sets its base typography/reset for
 * descendants of an element carrying `slds-scope`. That scoping also keeps SLDS
 * from fighting the scaffold's Tailwind elsewhere.
 *
 * The nav is SLDS's `slds-context-bar` — the same app-navigation bar Lightning
 * Experience renders for app tabs, so this reads as a real Salesforce app.
 */
export default function AppLayout() {
  const location = useLocation();
  const isActive = (path: string) => location.pathname === path;

  const navigationRoutes: { path: string; label: string }[] = getAllRoutes()
    .filter(
      route =>
        route.handle?.showInNavigation === true &&
        route.fullPath !== undefined &&
        route.handle?.label !== undefined
    )
    .map(
      route =>
        ({
          path: route.fullPath,
          label: route.handle?.label,
        }) as { path: string; label: string }
    );

  return (
    <div className="slds-scope">
      <div className="slds-context-bar">
        <div className="slds-context-bar__primary">
          <div className="slds-context-bar__item slds-no-hover slds-context-bar__item_divider-right">
            <Link to="/" className="slds-context-bar__label-action slds-context-bar__app-name">
              <span className="slds-truncate" title="Hotel Booking">
                Hotel Booking
              </span>
            </Link>
          </div>
        </div>
        <nav className="slds-context-bar__secondary" role="navigation">
          <ul className="slds-grid">
            {navigationRoutes.map(item => (
              <li
                key={item.path}
                className={`slds-context-bar__item ${
                  isActive(item.path) ? 'slds-is-active' : ''
                }`}
              >
                <Link to={item.path} className="slds-context-bar__label-action">
                  <span className="slds-truncate">{item.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <Outlet />
    </div>
  );
}
