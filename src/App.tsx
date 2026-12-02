import { useEffect, useState } from 'react';
import OrdersPage from './pages/OrdersPage';
import ImpositionPage from './pages/ImpositionPage';
import PrintPage from './pages/PrintPage';

type Route = 'orders' | 'impose' | 'print';

function parseRoute(): Route {
  const h = window.location.hash.replace(/^#\/?/, '').split('?')[0];
  if (h.startsWith('impose')) return 'impose';
  if (h.startsWith('print')) return 'print';
  return 'orders';
}

export default function App() {
  const [route, setRoute] = useState<Route>(parseRoute);

  useEffect(() => {
    const onHash = () => setRoute(parseRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  return (
    <div className="app-shell">
      <header className="app-nav no-print">
        <a className="brand" href="#/orders">
          <span className="brand-mark" aria-hidden>
            <svg viewBox="0 0 24 24" width="22" height="22">
              <rect x="2" y="3" width="20" height="18" rx="2" fill="rgba(255,255,255,0.18)" />
              <path d="M2 9h20M9 3v18M15 9v12" stroke="#fff" strokeWidth="1.6" />
            </svg>
          </span>
          <span className="brand-text">
            <b>拼版通</b>
            <small>名片 · 不干胶 · 吊牌 合版拼版</small>
          </span>
        </a>
        <nav className="nav-links">
          <a href="#/orders" className={route === 'orders' ? 'nav-active' : ''}>
            订单列表
          </a>
          <a href="#/impose" className={route === 'impose' ? 'nav-active' : ''}>
            拼版工作台
          </a>
          <a href="#/print" className={route === 'print' ? 'nav-active' : ''}>
            印刷单
          </a>
        </nav>
        <div className="nav-right">
          <span className="local-dot" />
          数据保存在本机浏览器
        </div>
      </header>

      <div className="app-main">
        {route === 'orders' && <OrdersPage />}
        {route === 'impose' && <ImpositionPage />}
        {route === 'print' && <PrintPage />}
      </div>

      <footer className="app-footer no-print">
        拼版通 · 所有拼版计算与数据均在浏览器本地完成，不上传任何订单信息
      </footer>
    </div>
  );
}
