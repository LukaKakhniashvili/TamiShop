import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { loadDictionary } from './i18n';
import './index.css';
import './styles/store.css';

// ლექსიკონი იტვირთება კომპონენტებამდე, რომ მოდულის დონის ტექსტებიც ითარგმნოს
loadDictionary()
  .catch(() => {})
  .then(() => import('./components/AccessGate.jsx'))
  .then(({ default: AccessGate }) => {
    ReactDOM.createRoot(document.getElementById('root')).render(
      <React.StrictMode>
        <BrowserRouter>
          <AccessGate />
        </BrowserRouter>
      </React.StrictMode>
    );
  });
