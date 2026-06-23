import { createBrowserRouter, RouterProvider } from 'react-router';
import { routes } from '@/routes';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/global.css';
// SLDS for Salesforce parity. Imported UNLAYERED (after Tailwind, which lives in
// @layer) so SLDS reliably wins the cascade inside our `.slds-scope` subtree.
// design-system-react was rejected: it calls the React-19-removed findDOMNode in
// combobox/date-picker/popover/modal — this CSS is the same stylesheet it emits.
import '@salesforce-ux/design-system/assets/styles/salesforce-lightning-design-system.min.css';

// Normalize basename: strip trailing slash so it matches URLs like /lwr/application/ai/c-app
const rawBasePath = (globalThis as any).SFDC_ENV?.basePath;
const basename =
  typeof rawBasePath === 'string' ? rawBasePath.replace(/\/+$/, '') : undefined;
const router = createBrowserRouter(routes, { basename });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>
);
