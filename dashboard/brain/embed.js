// Inside a window of the Brain page (2026-09-26, stage 3): a link to another page of the site asks the Brain page
// to show that page in its window instead of navigating this frame away; a link home closes the window. Links to
// other sites open in a new tab as they always did. An app (brainScreener, the game, the World Cup tip game) moves
// freely inside its own folder — its tests, results and tables are its own pages, in the same window.
(() => {
  if (window.parent === window) return;
  const PAGES = /^\/(scanner|registry|services|defi|liquidity|agents|nft|library|whitepaper|advantage|session|source|token|faq|roadmap|archive|brainscreener|game|brain-game|worldcup|list|agent|screener|board|jobs|settle|venus|pass|set-and-earn|pancakeswap|brainbook|wall|pop|xmas|brain\/pop|connect|agent-id|buy)(\/|$|\?)/; // buy (13.12.), as in brain.js
  const APPS = /^\/(brainscreener|game|brain-game|worldcup)(\/|$)/;
  const home = location.pathname.split('/')[1];
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]'); if (!a || e.defaultPrevented) return;
    // a download (the Brainbook's BRAIN button hands over an SVG as a blob link) is the browser's, never the window's (2026-11-22)
    if (a.hasAttribute('download') || /^(blob|data):/i.test(a.getAttribute('href') || '')) return;
    if (a.target === '_blank' && !a.href.startsWith(location.origin)) return;
    const u = new URL(a.getAttribute('href'), location.href);
    // inside an Arabic window the links are /ar/<page>: tested as the page they are, sent on with their prefix (13.12.:
    // a link to /ar/board matched no page and closed the window)
    const en = (p) => p.replace(/^\/(?:ar|zh)(?=\/|$)/, '') || '/', up = en(u.pathname);
    if (u.origin !== location.origin) { if (!a.target) a.target = '_blank'; return; } // another site: never inside the window
    if (u.pathname === location.pathname && (u.hash || a.getAttribute('href').startsWith('#'))) return; // an anchor on this page
    if (APPS.test(en(location.pathname)) && up.split('/')[1] === en(location.pathname).split('/')[1]) return; // an app's own page
    if (/\.(txt|zip|json|pdf|md|xml|mp4)$/i.test(up) || /^\/(api|mcp|join|ask|fix|learn|source\.git)(\/|$)/i.test(up)) { if (!a.target) a.target = '_blank'; return; } // a file, JSON or text for agents (2.12.: + /api, /mcp, /ask, /fix, /learn): its own tab
    if (/^\/classic(\/|$)/.test(up)) { a.target = '_top'; return; } // the Classic page is the whole site, not a window (2.12.)
    e.preventDefault();
    if (up === '/' && u.searchParams.has('pop')) parent.postMessage({ bp: 'page', path: '/brain/pop?pop=play', title: 'Brain Pop' }, location.origin); // "Play now": the game in the same window
    else if (PAGES.test(up)) parent.postMessage({ bp: 'page', path: u.pathname + u.search + u.hash, title: a.textContent.trim().slice(0, 60) }, location.origin);
    else parent.postMessage({ bp: 'home', hash: u.hash }, location.origin);
  }, true);
  // Esc inside the frame does what it does outside it: one step back to where you were (brain.js stepBack)
  addEventListener('keydown', (e) => { if (e.key === 'Escape') parent.postMessage({ bp: 'home', esc: 1 }, location.origin); });
  parent.postMessage({ bp: 'ready', title: document.title }, location.origin);
})();
