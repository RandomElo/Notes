import { expect, test } from '@playwright/test';
import { fermer, lancer, preparer } from './app';

// La page installée est lue en file:// : la CSP doit y être en vigueur, pas seulement écrite.

test('la page de l’application construite n’appelle pas le réseau et n’exécute pas de script en ligne', async () => {
  const session = await lancer(await preparer());

  // L'événement de la CSP, et non l'échec de la demande : l'essai ne dépend pas du réseau.
  // En texte : le code tourne dans la page, les essais sont typés sans le DOM.
  const bloquees = await session.page.evaluate(`(async () => {
    const directives = [];
    document.addEventListener('securitypolicyviolation', (evenement) => directives.push(evenement.effectiveDirective));
    await fetch('https://example.com').catch(() => undefined);
    const script = document.createElement('script');
    script.textContent = 'window.scriptEnLigne = true;';
    document.body.append(script);
    await new Promise((resoudre) => setTimeout(resoudre, 500));
    return { directives: directives.sort(), scriptExecute: 'scriptEnLigne' in window };
  })()`);

  expect(bloquees).toEqual({ directives: ['connect-src', 'script-src-elem'], scriptExecute: false });
  await fermer(session);
});
