import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { loadDictionary } from './i18n';
import './index.css';
import './styles/store.css';

// ლექსიკონი იტვირთება კომპონენტებამდე, რომ მოდულის დონის ტექსტებიც ითარგმნოს
loadDictionary()
  .catch(() => {})
  .then(() => import('./App.jsx'))
  .then(({ default: App }) => {
    ReactDOM.createRoot(document.getElementById('root')).render(
      <React.StrictMode>
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <App />
        </BrowserRouter>
      </React.StrictMode>
    );
  });
