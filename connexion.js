// Connexion, puis chargement de l'application depuis l'espace privé de Supabase. Aucune donnée ni aucun prix dans ce dépôt.
(function () {
'use strict';
const C = window.CONFIG, $ = id => document.getElementById(id), CLE = 'fichesLots.session', CACHE = 'fiches-lots';
const lit = () => { try { return JSON.parse(localStorage.getItem(CLE)); } catch (e) { return null; } };
const garde = s => { try { s ? localStorage.setItem(CLE, JSON.stringify(s)) : localStorage.removeItem(CLE); } catch (e) {} };
let session = lit(), enCours = null;
class Refus extends Error {}
const ERR = { invalid_credentials: 'Identifiant ou mot de passe incorrect.', same_password: 'Le nouveau mot de passe doit être différent de l\'ancien.', weak_password: 'Mot de passe trop faible.', over_request_rate_limit: 'Trop de tentatives : réessayez dans quelques minutes.' };
async function auth(chemin, corps, methode, jeton) {
  const r = await fetch(`${C.url}/auth/v1/${chemin}`, { method: methode || 'POST', headers: Object.assign({ apikey: C.cle, 'Content-Type': 'application/json' }, jeton && { Authorization: 'Bearer ' + jeton }), body: corps ? JSON.stringify(corps) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new (r.status < 500 && r.status !== 429 ? Refus : Error)(ERR[j.error_code] || (r.status === 429 ? ERR.over_request_rate_limit : 'Connexion impossible.')); throw e; }
  return j;
}
const retient = j => { session = { a: j.access_token, r: j.refresh_token, x: Date.now() + (j.expires_in || 3600) * 1000 }; garde(session); };
async function jeton() {
  const s = lit(); if (s && (!session || s.x > session.x)) session = s;  // jeton renouvelé dans un autre onglet
  if (!session) throw new Refus('Connexion expirée.');
  if (session.x - Date.now() > 60000) return session.a;
  enCours = enCours || auth('token?grant_type=refresh_token', { refresh_token: session.r }).then(retient).finally(() => { enCours = null; });
  try { await enCours; } catch (e) { if (e instanceof Refus) { garde(null); session = null; } throw e; }
  return session.a;
}
async function rpc(nom, args) {
  const r = await fetch(`${C.url}/rest/v1/rpc/${nom}`, { method: 'POST', headers: { apikey: C.cle, Authorization: 'Bearer ' + await jeton(), 'Content-Type': 'application/json' }, body: JSON.stringify(args || {}) });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j && ['P0001', '42501'].includes(j.code) ? j.message : 'Le serveur n\'a pas pu traiter la demande.');
  return j;
}
async function fonction(nom, corps) {
  const r = await fetch(`${C.url}/functions/v1/${nom}`, { method: 'POST', headers: { apikey: C.cle, Authorization: 'Bearer ' + await jeton(), 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j && j.message ? j.message : 'Le serveur n\'a pas pu traiter la demande.');
  return j;
}
async function fichier(nom, version) {
  const u = `${C.url}/storage/v1/object/authenticated/site/${nom}?v=${version || Date.now()}`;
  let c = null; if (version && window.caches) try { c = await caches.open(CACHE); const m = await c.match(u); if (m) return m; } catch (e) { c = null; }
  const r = await fetch(u, { headers: { apikey: C.cle, Authorization: 'Bearer ' + await jeton() }, cache: 'no-store' });
  if (!r.ok) throw new Error('Fichier indisponible : ' + nom);
  if (c) try { for (const k of await c.keys()) if (k.url.split('?')[0] === u.split('?')[0]) await c.delete(k); await c.put(u, r.clone()); } catch (e) {}
  return r;
}
async function deconnexion() {
  try { await auth('logout?scope=local', null, 'POST', await jeton()); } catch (e) {}
  garde(null); if (window.caches) try { await caches.delete(CACHE); } catch (e) {}
  location.reload();
}
function motDePasse() {
  const d = document.createElement('dialog'); d.style.cssText = 'border:1px solid #01253B;border-radius:12px;padding:22px;width:300px;font:14px Helvetica,Arial,sans-serif;color:#01253B';
  const champ = n => `<label style="display:block;margin:10px 0 4px">${n}</label><input type="password" autocomplete="new-password" style="width:100%;box-sizing:border-box;padding:8px;font:inherit">`;
  d.innerHTML = `<b>Changer mon mot de passe</b>${champ('Nouveau mot de passe (6 caractères au moins)')}${champ('Confirmation')}<p style="color:#E20026;min-height:18px;margin:10px 0"></p><button type="button">Enregistrer</button> <button type="button">Annuler</button>`;
  const [a, b] = d.querySelectorAll('input'), [ok, non] = d.querySelectorAll('button'), m = d.querySelector('p');
  non.onclick = () => d.close(); d.onclose = () => d.remove();
  ok.onclick = async () => {
    if (a.value.length < 6) { m.textContent = '6 caractères au moins.'; return; }
    if (a.value !== b.value) { m.textContent = 'Les deux saisies ne correspondent pas.'; return; }
    ok.disabled = true; try { await auth('user', { password: a.value }, 'PUT', await jeton()); d.close(); alert('Mot de passe modifié.'); } catch (e) { m.textContent = e.message; ok.disabled = false; }
  };
  document.body.appendChild(d); d.showModal();
}
async function ouvre() {
  const espace = await rpc('mon_espace');
  if (!espace) { garde(null); session = null; throw new Refus('Ce compte n\'est pas autorisé sur ce site.'); }
  window.EN_LIGNE = { espace, rpc, fonction, fichier, deconnexion, motDePasse };
  const [js, accueil] = await Promise.all([fichier('application.js').then(r => r.text()), fichier('accueil.json').then(r => r.json())]);
  window.EN_LIGNE.accueil = accueil;
  const lance = src => new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => ko(new Error('Chargement impossible.')); document.head.appendChild(s); });
  await lance('lib/pptxgen.bundle.js');
  await lance(URL.createObjectURL(new Blob([js], { type: 'text/javascript' })));
}
function formulaire(msg) { $('cx').hidden = false; $('cxMsg').textContent = msg || ''; $('cxOk').disabled = false; $('cxId').focus(); }
$('cx').onsubmit = async e => {
  e.preventDefault(); $('cxOk').disabled = true; $('cxMsg').textContent = '';
  const id = $('cxId').value.trim().toLowerCase();
  try { retient(await auth('token?grant_type=password', { email: id.includes('@') ? id : `${id}@${C.domaine}`, password: $('cxMdp').value })); $('cxMdp').value = ''; await ouvre(); }
  catch (x) { formulaire(x instanceof TypeError ? 'Serveur injoignable : vérifiez votre connexion internet.' : x.message); }
};
if (session) ouvre().catch(x => formulaire(x instanceof TypeError ? 'Serveur injoignable : vérifiez votre connexion internet.' : x.message)); else formulaire();
})();
