'use strict';
document.getElementById('f').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = document.getElementById('err');
  err.textContent = '';
  try {
    const res = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: document.getElementById('email').value, password: document.getElementById('pw').value }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { err.textContent = j.error || 'Erro ao entrar'; return; }
    location.href = '/';
  } catch { err.textContent = 'Sem ligação ao servidor'; }
});
