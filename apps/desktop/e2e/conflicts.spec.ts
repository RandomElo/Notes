import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { editeur, fermer, lancer, lireCorps, lireVault, ouvrirPage, preparer } from './app';

// Écran de résolution des conflits (docs/spec/sync.md), sur une page qui a une version mise de côté.

const corpsA = 'Sortie longue dimanche : 18 km, puis footing.\n\n- Jeudi : 3 × 3 km\n\nFin\n';
const corpsB = 'Sortie longue dimanche : 20 km, puis footing.\n\n* Jeudi : 2 × 5 km\n\nFin\n';
const sauvegarde = 'Courses/page.conflit-2026-10-03-190212.md';

test('un conflit se résout dans la page : choix, poignée, validation', async () => {
  const dossiers = await preparer();
  const fichier = join(dossiers.vault, 'Courses', 'page.md');
  const enTete = (await readFile(fichier, 'utf8')).split('---\n').slice(0, 2).join('---\n') + '---\n';
  await writeFile(fichier, enTete + corpsA);
  await writeFile(join(dossiers.vault, sauvegarde), enTete + corpsB);
  const session = await lancer(dossiers);
  const { page, vault } = session;

  await ouvrirPage(page, 'Courses');
  const bandeau = page.getByRole('alert').filter({ hasText: 'modifiée ailleurs' });
  await expect(bandeau).toBeVisible();
  await bandeau.getByRole('button', { name: 'Résoudre' }).click();

  const fenetre = page.getByRole('dialog', { name: 'Conflits' });
  await expect(fenetre).toBeVisible();
  const valider = fenetre.getByRole('button', { name: 'Valider' });
  await expect(valider).toBeDisabled();
  const barres = fenetre.getByRole('toolbar');
  await expect(barres).toHaveCount(2);
  // À côté de la barre de défilement, un repère par différence, à régler.
  const reperes = fenetre.locator('[data-reperes] button');
  await expect(reperes).toHaveCount(2);
  await expect(fenetre.locator('[data-reperes] button[data-reglee="false"]')).toHaveCount(2);

  // Paragraphe : les deux passages, B après A.
  await barres.nth(0).getByRole('button', { name: 'Les deux' }).click();
  await expect(valider).toBeDisabled();
  await expect(fenetre.locator('[data-reperes] button[data-reglee="true"]')).toHaveCount(1);
  // Fermée par Échap puis rouverte, la fenêtre reprend le choix déjà fait.
  await page.keyboard.press('Escape');
  await expect(fenetre).toHaveCount(0);
  await bandeau.getByRole('button', { name: 'Résoudre' }).click();
  await expect(fenetre.locator('[data-reperes] button[data-reglee="true"]')).toHaveCount(1);
  // Bloc : la version B remonte au-dessus du paragraphe par sa poignée, A reste gardée d'office.
  await page.locator('[data-poignee="b"]').focus();
  await page.keyboard.press('Control+Shift+ArrowUp');
  await expect(page.locator('[data-poignee="b"]')).toBeFocused();
  await expect(valider).toBeEnabled();

  await page.getByRole('button', { name: 'Aperçu' }).click();
  await expect(fenetre.locator('article .notes-page').first()).toContainText('Jeudi : 2 × 5 km');
  await valider.click();

  // La fenêtre se ferme sur la page, enregistrée, et la version mise de côté a disparu.
  await expect(fenetre).toHaveCount(0);
  await expect(editeur(page)).toContainText('18 km, 20 km');
  await expect(bandeau).toHaveCount(0);
  expect(await lireCorps(vault, 'Courses')).toBe('* Jeudi : 2 × 5 km\n\nSortie longue dimanche : 18 km, 20 km, puis footing.\n\n- Jeudi : 3 × 3 km\n\nFin\n');
  expect(Object.keys(await lireVault(vault))).not.toContain(sauvegarde);
  await fermer(session);
});

test('« Tout A » rend la page à l’identique, et revenir à la page ne change rien', async () => {
  const dossiers = await preparer();
  const fichier = join(dossiers.vault, 'Courses', 'page.md');
  const enTete = (await readFile(fichier, 'utf8')).split('---\n').slice(0, 2).join('---\n') + '---\n';
  await writeFile(fichier, enTete + corpsA);
  await writeFile(join(dossiers.vault, sauvegarde), enTete + corpsB);
  const session = await lancer(dossiers);
  const { page, vault } = session;
  const avant = await lireVault(vault);

  await ouvrirPage(page, 'Courses');
  await page.getByRole('button', { name: 'Résoudre' }).click();
  await page.getByRole('button', { name: 'Retour' }).click();
  await expect(page.getByRole('dialog', { name: 'Conflits' })).toHaveCount(0);
  await expect(editeur(page)).toBeVisible();
  expect(await lireVault(vault)).toEqual(avant);

  await page.getByRole('button', { name: 'Résoudre' }).click();
  await page.getByRole('button', { name: 'Tout A' }).click();
  await page.getByRole('button', { name: 'Valider' }).click();
  await expect(editeur(page)).toBeVisible();
  expect(await lireCorps(vault, 'Courses')).toBe(corpsA);
  expect(Object.keys(await lireVault(vault))).not.toContain(sauvegarde);
  await fermer(session);
});

test('un ordre de sous-pages en conflit se règle dans la fenêtre : l’autre version peut être gardée', async () => {
  const dossiers = await preparer();
  const fichierSauvegarde = join(dossiers.vault, 'Projets', '.order.conflit-2026-10-03-190212');
  await writeFile(fichierSauvegarde, '0199a0b0-0000-7000-8000-000000000003\n0199a0b0-0000-7000-8000-000000000004\n0199a0b0-0000-7000-8000-0000000000ff\n');
  const session = await lancer(dossiers);
  const { application, page, vault } = session;

  // Sans NAS, la sync ne liste pas les sauvegardes : on lui fait annoncer celle-ci, comme après un cycle.
  await application.evaluate(({ BrowserWindow }, sauvegardes) => {
    for (const fenetre of BrowserWindow.getAllWindows()) {
      fenetre.webContents.send('sync:etat-modifie', { etat: 'conflit', message: 'Conflit à régler', derniereSync: null, injoignableDepuis: null, sauvegardes, erreurs: [], refuses: [] });
    }
  }, ['Projets/.order.conflit-2026-10-03-190212']);
  // L'alerte du bas ouvre directement la fenêtre des conflits.
  await page.getByRole('button', { name: 'Synchronisation : Conflit à régler' }).click();

  const fenetre = page.getByRole('dialog', { name: 'Conflits' });
  await expect(fenetre).toContainText('Ordre des sous-pages de « Projets »');
  await fenetre.getByRole('button', { name: /^Résoudre/ }).click();
  const autre = fenetre.locator('section').filter({ hasText: 'Autre version' });
  await expect(autre.getByRole('listitem')).toHaveText([/Refonte du NAS/, /Site perso/, /Page qui n’existe plus/]);
  await autre.getByRole('button', { name: 'Garder cet ordre' }).click();

  await expect(fenetre).toHaveCount(0);
  const fichiers = await lireVault(vault);
  expect(fichiers['Projets/.order']).toBe('0199a0b0-0000-7000-8000-000000000003\n0199a0b0-0000-7000-8000-000000000004\n');
  expect(Object.keys(fichiers)).not.toContain('Projets/.order.conflit-2026-10-03-190212');
  await fermer(session);
});
