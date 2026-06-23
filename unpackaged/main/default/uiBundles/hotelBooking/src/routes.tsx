import type { RouteObject } from 'react-router';
import AppLayout from '@/appLayout';
import Properties from './pages/Properties';
import Search from './pages/Search';
import Book from './pages/Book';
import Home from './pages/Home';
import NotFound from './pages/NotFound';

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <AppLayout />,
    children: [
      {
        index: true,
        element: <Properties />,
        handle: { showInNavigation: true, label: 'Properties' },
      },
      {
        path: 'search',
        element: <Search />,
        handle: { showInNavigation: true, label: 'Search' },
      },
      {
        path: 'book',
        element: <Book />,
        handle: { showInNavigation: true, label: 'Book a Room' },
      },
      {
        path: 'home',
        element: <Home />,
        handle: { showInNavigation: true, label: 'Home' },
      },
      {
        path: '*',
        element: <NotFound />,
      },
    ],
  },
];
