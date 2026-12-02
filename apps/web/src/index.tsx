import './index.css';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { temaAwal, terapkanTema } from './ui';

terapkanTema(temaAwal()); // sebelum render pertama: kurangi kedip tema

const el = document.getElementById('root');
if (!el) throw new Error('Elemen #root tidak ditemukan');
createRoot(el).render(<App />);
