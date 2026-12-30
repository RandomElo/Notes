import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { attendreEnregistrement, editeur, fermer, lancer, ouvrirPage, preparerCoursesClassique } from './app';

// Rapport de problème (docs/spec/rapport.md) : l'ampoule de la barre du bas enregistre un moment, puis écrit un dossier.

test('l’ampoule enregistre touches et clics, puis écrit le rapport dans le profil', async () => {
  const session = await lancer(await preparerCoursesClassique());
  const { page, profil } = session;
  await ouvrirPage(page, 'Courses');

  // La sync n'est qu'une icône à gauche, l'ampoule est à droite.
  const barre = page.getByRole('contentinfo');
  const sync = barre.getByRole('button', { name: /Synchronisation/ });
  await expect(sync).toBeVisible();
  await expect(sync).toHaveText('');

  await page.getByRole('button', { name: 'Enregistrer un problème' }).click();
  await page.getByRole('radio', { name: 'Jusqu’à l’arrêt' }).click();
  await page.getByRole('button', { name: 'Démarrer' }).click();
  await expect(page.getByRole('button', { name: 'Enregistrement du problème en cours' })).toBeVisible();

  await editeur(page).locator('li', { hasText: 'Tomates' }).first().locator('p').click();
  await page.keyboard.press('End');
  await page.keyboard.type('zz', { delay: 20 });
  await page.keyboard.press('Control+b');
  await attendreEnregistrement(page);

  await page.getByRole('button', { name: 'Enregistrement du problème en cours' }).click();
  await page.getByRole('button', { name: 'Terminer' }).click();
  const fenetre = page.getByRole('dialog', { name: 'Rapport de problème' });
  await expect(fenetre).toBeVisible();
  // Sans description, rien ne s'enregistre.
  await expect(fenetre.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
  await fenetre.getByRole('textbox', { name: 'Le problème' }).fill('Le curseur saute après « zz ».');
  await fenetre.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(fenetre.getByText('Rapport enregistré.')).toBeVisible();

  const dossiers = await readdir(join(profil, 'rapports'));
  expect(dossiers).toHaveLength(1);
  const dossier = join(profil, 'rapports', dossiers[0]!);
  const fichiers = (await readdir(dossier)).sort();
  expect(fichiers).toEqual(['capture-debut.png', 'capture-fin.png', 'page.md', 'rapport.md']);
  const rapport = await readFile(join(dossier, 'rapport.md'), 'utf8');
  expect(rapport).toContain('Le curseur saute après « zz ».');
  expect(rapport).toMatch(/touche\s+z\s+→ éditeur/);
  expect(rapport).toMatch(/touche\s+Ctrl\+B/);
  expect(rapport).toMatch(/clic\s+gauche/);
  expect(rapport).toContain('document modifié');
  expect(rapport).toMatch(/appel\s+enregistrerPage/);
  expect(await readFile(join(dossier, 'page.md'), 'utf8')).toContain('Tomates');

  await fenetre.getByRole('button', { name: 'Fermer' }).click();
  await expect(fenetre).toHaveCount(0);
  await fermer(session);
});
