import { createRoot } from 'react-dom/client';
import pdfWorkerCode from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?raw';
import App from './App.tsx';
import './index.css';
import { setPdfWorkerSrc } from './utils/pdfParser';

if (typeof window !== 'undefined' && typeof Blob !== 'undefined') {
  const workerBlob = new Blob([pdfWorkerCode], { type: 'text/javascript' });
  setPdfWorkerSrc(URL.createObjectURL(workerBlob));
}

createRoot(document.getElementById('root')!).render(<App />);
