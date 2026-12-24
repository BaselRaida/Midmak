import { render } from 'preact';
import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/500.css';
import '@fontsource/ibm-plex-sans-arabic/700.css';
import './style.css';
import { App } from './App.tsx';
import { restoreFont } from './font.ts';
import { startPolling } from './store.ts';

// Wait briefly so headings do not flash in another font, but never hold the app back.
await Promise.race([restoreFont(), new Promise(r => setTimeout(r, 800))]);
render(<App />, document.getElementById('app')!);
startPolling();
if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('./sw.js');
