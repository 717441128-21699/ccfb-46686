import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { store } from './store';
import './styles.css';

const el = document.getElementById('root');
if (!el) throw new Error('root element not found');

// 开发环境暴露 store，便于自动化冒烟与调试（生产构建中 DEV 常量被替换并剔除）
if (import.meta.env.DEV) {
  (window as unknown as { __gang?: unknown }).__gang = { store };
}

createRoot(el).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
