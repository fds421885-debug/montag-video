import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { installHeadlessRenderBridge } from './render/headlessBridge.ts';

const params = new URLSearchParams(window.location.search);
if (params.get('renderMode') === '1') {
  installHeadlessRenderBridge();
  document.getElementById('root')!.textContent = 'MONTAGE_HEADLESS_RENDER_READY';
} else {
  createRoot(document.getElementById('root')!).render(<App />);
}
