import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
import { applyLang } from './lib/i18n.js';
applyLang();
createRoot(document.getElementById('root')).render(<App />);
