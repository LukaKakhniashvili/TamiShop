import React from 'react';
import ReactDOM from 'react-dom/client';
import { RouterProvider, createBrowserRouter } from 'react-router-dom';
import AccessGate from './components/AccessGate';
import './styles/base.css';
import './styles/admin.css';

// data router საჭიროა useBlocker-ისთვის (შეუნახავი ცვლილებების გაფრთხილება); როუტები — App.jsx
const router = createBrowserRouter([{ path: '*', element: <AccessGate /> }]);

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>
);
