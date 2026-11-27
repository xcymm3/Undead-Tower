import { createElement } from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import '../tokens.css';
import './style.css';
import { App } from './App';
import './ui/armory.css';
import './ui/mobile.css';

ReactDOM.createRoot(document.getElementById('root')!).render(createElement(App));
