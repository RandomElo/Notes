import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { actionDePage, fermer, lancer, ouvrirPage, preparer, rubrique, titreDePage } from './app';

// Anti-régression avant le découpage d'App.tsx et de DatabaseView.tsx (audit M4, M5) : quel écran
// occupe le centre, et ce que la base refuse.

const boutonReglages = (page: Page) => page.getByRole('button', { name: 'Réglages', exact: true });
const boutonCorbeille = (page: Page) => page.getByRole('button', { name: 'Corbeille', exact: true });
const reglages = (page: Page) => page.getByRole('navigation', { name: 'Rubriques des réglages' });
const corbeille = (page: Page) => page.getByRole('heading', { name: 'Corbeille', exact: true });
const theme = (page: Page) => page.locator('section[aria-labelledby="titre-theme"]');

test('un seul écran au centre : réglages, thème, corbeille ; Échap revient d’un niveau', async () => {
  const session = await lancer(await preparer());
  const { page } = session;
  await ouvrirPage(page, 'Projets');

  await boutonReglages(page).click();
  await expect(reglages(page)).toBeVisible();
  await expect(titreDePage(page)).toBeHidden();
  await page.getByRole('button', { name: 'Modifier le thème' }).click();
  await expect(theme(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(theme(page)).toBeHidden();
  await expect(reglages(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(reglages(page)).toBeHidden();
  await expect(titreDePage(page)).toHaveText('Projets');

  // La corbeille chasse les réglages, et l'inverse ; son bouton la referme.
  await boutonReglages(page).click();
  await boutonCorbeille(page).click();
  await expect(corbeille(page)).toBeVisible();
  await expect(reglages(page)).toBeHidden();
  await boutonReglages(page).click();
  await expect(reglages(page)).toBeVisible();
  await expect(corbeille(page)).toBeHidden();
  await boutonReglages(page).click();
  await expect(titreDePage(page)).toHaveText('Projets');
  await boutonCorbeille(page).click();
  await page.keyboard.press('Escape');
  await expect(corbeille(page)).toBeHidden();
  await boutonCorbeille(page).click();
  await boutonCorbeille(page).click();
  await expect(titreDePage(page)).toHaveText('Projets');

  // Ouvrir une page depuis l'arborescence quitte n'importe quel écran.
  await boutonReglages(page).click();
  await ouvrirPage(page, 'Bienvenue');
  await expect(reglages(page)).toBeHidden();
  await boutonCorbeille(page).click();
  await ouvrirPage(page, 'Projets');
  await expect(corbeille(page)).toBeHidden();

  // L'historique des fonctions IA remplace les réglages, Échap rend la page.
  await boutonReglages(page).click();
  await rubrique(page, 'Fonctions IA');
  await page.getByRole('button', { name: 'Historique', exact: true }).click();
  await expect(reglages(page)).toBeHidden();
  await expect(titreDePage(page)).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(titreDePage(page)).toHaveText('Projets');
  await fermer(session);
});

test('base sans pages : nom de champ refusé, retrait d’une colonne remplie seulement après confirmation', async () => {
  const session = await lancer(await preparer());
  const { page, vault } = session;
  const fichier = join(vault, 'Projets', 'page.md');
  await ouvrirPage(page, 'Projets');
  await actionDePage(page, 'Passer en base de données');
  await page.getByRole('dialog', { name: 'Passer en base de données' }).getByRole('button', { name: /^Lignes sans page/ }).click();
  const base = page.getByRole('region', { name: 'Base de données' });
  await base.getByRole('button', { name: 'Nouvelle ligne' }).click();
  await page.keyboard.type('Vélo');
  await page.keyboard.press('Enter');
  await base.getByRole('button', { name: /^État de Vélo/ }).click();
  await page.getByRole('menuitem', { name: 'Fait' }).click();
  await expect.poll(() => readFile(fichier, 'utf8')).toMatch(/\| Vélo +\| Fait +\|/);

  // « Page » est la colonne des titres : un champ ne peut pas prendre ce nom.
  await base.getByRole('button', { name: 'Actions du champ État' }).click();
  await page.getByRole('menuitem', { name: 'Renommer' }).click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Page');
  await page.keyboard.press('Enter');
  await expect(base.getByRole('alert')).toContainText('n\'est pas un nom de champ possible');
  expect(await readFile(fichier, 'utf8')).toContain('name: État');

  const retirer = async (accepter: boolean) => {
    page.once('dialog', (dialogue) => void (accepter ? dialogue.accept() : dialogue.dismiss()));
    await base.getByRole('button', { name: 'Actions du champ État' }).click();
    await page.getByRole('menuitem', { name: 'Retirer le champ' }).click();
  };
  await retirer(false);
  await expect(base.getByRole('button', { name: 'Actions du champ État' })).toBeVisible();
  expect(await readFile(fichier, 'utf8')).toMatch(/\| Vélo +\| Fait +\|/);
  await retirer(true);
  await expect(base.getByRole('button', { name: 'Actions du champ État' })).toHaveCount(0);
  await expect.poll(() => readFile(fichier, 'utf8')).not.toContain('Fait');
  await fermer(session);
});
