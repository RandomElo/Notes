import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { attendreEnregistrement, editeur, fermer, lancer, ligne, lireCorps, lireVault, ouvrirPage, preparer, preparerCoursesClassique, titreDePage } from './app';

// Critère de sortie de J2 : aller-retour Markdown sans perte, vérifié dans l'application réelle.

test('ouvrir toutes les pages sans rien modifier ne change pas un octet du vault', async () => {
  const session = await lancer(await preparer());
  const avant = await lireVault(session.vault);
  const { page } = session;

  for (const titre of ['Bienvenue', 'Courses', 'Projets', 'Journal']) {
    await ouvrirPage(page, titre);
  }
  // La page Bienvenue contient tous les types de blocs : on vérifie qu'ils sont bien rendus.
  await ouvrirPage(page, 'Bienvenue');
  const contenu = editeur(page);
  await expect(contenu.locator('h1')).toHaveText('Bienvenue dans Notes');
  await expect(contenu.locator('h5')).toHaveText('Code et tableau');
  await expect(contenu.locator('ul[data-type="taskList"] li')).toHaveCount(2);
  await expect(contenu.locator('table th')).toHaveText(['Colonne', 'Autre']);
  await expect(contenu.locator('div[data-callout]')).toContainText('Un callout reste lisible');

  // Un clic et un déplacement du curseur ne sont pas des modifications.
  await contenu.locator('h1').click();
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(1500);

  await fermer(session);
  expect(await lireVault(session.vault)).toEqual(avant);
});

test('une frappe est enregistrée, et seul le bloc modifié change dans le fichier', async () => {
  const session = await lancer(await preparer());
  const { page, vault } = session;
  const fichier = join(vault, 'Bienvenue', 'page.md');
  const avant = (await readFile(fichier, 'utf8')).split('\n');

  await ouvrirPage(page, 'Bienvenue');
  await editeur(page).locator('p', { hasText: 'Cette page rassemble' }).click();
  await page.keyboard.press('End');
  await page.keyboard.type(' Ajout de test.');
  await attendreEnregistrement(page);

  const apres = (await readFile(fichier, 'utf8')).split('\n');
  expect(apres.length).toBe(avant.length);
  const changees = apres.flatMap((texte, numero) => (texte === avant[numero] ? [] : [texte]));
  expect(changees).toHaveLength(2);
  expect(changees[0]).toMatch(/^updated: /);
  expect(changees[1]).toBe("Cette page rassemble tous les types de blocs. Elle sert aux essais et aux tests d'aller-retour. Ajout de test.");

  // Après redémarrage, la page se retrouve telle qu'elle a été écrite.
  await fermer(session);
  const relance = await lancer(session);
  await ouvrirPage(relance.page, 'Bienvenue');
  await expect(editeur(relance.page).locator('p', { hasText: 'Ajout de test.' })).toBeVisible();
  await fermer(relance);
  expect((await readFile(fichier, 'utf8')).split('\n')).toEqual(apres);
});

test('les raccourcis de saisie Markdown produisent les bons blocs et le bon fichier', async () => {
  const session = await lancer(await preparer());
  const { page, vault } = session;
  await ouvrirPage(page, 'Projets');
  await editeur(page).click();

  const taper = (texte: string) => page.keyboard.type(texte, { delay: 15 });
  const entree = (fois = 1) => page.keyboard.press('Enter').then(async () => {
    for (let i = 1; i < fois; i++) {
      await page.keyboard.press('Enter');
    }
  });

  await taper('# Titre un');
  await entree();
  await taper('##### Titre cinq');
  await entree();
  await taper("Du **gras**, de l'*italique*, du ~~barré~~, du `code`, du ==surlignage== et (**entre parenthèses**).");
  await entree();
  await taper('- puce');
  await entree();
  await taper('autre puce');
  await entree(2);
  await taper('1. premier');
  await entree();
  await taper('second');
  await entree(2);
  await taper('[] à faire');
  await entree();
  await taper('encore');
  await entree(2);
  // Ni citation ni séparateur : « > » et « --- » restent du texte.
  await taper('> pas une citation');
  await entree();
  await taper('---');
  await entree();
  await taper('```ts ');
  await taper('const a = 1;');
  await page.keyboard.press('Control+Enter');
  await taper('fin');
  await attendreEnregistrement(page);

  const contenu = editeur(page);
  await expect(contenu.locator('h1')).toHaveText('Titre un');
  await expect(contenu.locator('h5')).toHaveText('Titre cinq');
  await expect(contenu.locator('strong')).toHaveText(['gras', 'entre parenthèses']);
  await expect(contenu.locator('em')).toHaveText('italique');
  await expect(contenu.locator('s')).toHaveText('barré');
  await expect(contenu.locator('p code')).toHaveText('code');
  // Plus de surlignage à la saisie : « ==texte== » reste du texte.
  await expect(contenu.locator('mark')).toHaveCount(0);
  await expect(contenu.locator('ul:not([data-type]) li')).toHaveCount(2);
  await expect(contenu.locator('ol li')).toHaveCount(2);
  await expect(contenu.locator('ul[data-type="taskList"] li')).toHaveCount(2);
  await expect(contenu.locator('blockquote')).toHaveCount(0);
  await expect(contenu.locator('hr')).toHaveCount(0);
  await expect(contenu.locator('pre code')).toHaveText('const a = 1;');

  expect(await lireCorps(vault, 'Projets')).toBe(
    [
      '# Titre un',
      '##### Titre cinq',
      // La parenthèse se ferme seule, avec une espace de chaque côté ; la taper ensuite saute « ) ».
      "Du **gras**, de l'*italique*, du ~~barré~~, du `code`, du \\==surlignage\\== et ( **entre parenthèses** ).",
      '- puce\n- autre puce',
      '1. premier\n2. second',
      '- [ ] à faire\n- [ ] encore',
      '\\> pas une citation',
      '\\---',
      '```ts\nconst a = 1;\n```',
      'fin',
    ].join('\n\n') + '\n',
  );

  // Raccourcis clavier de mise en forme (docs/raccourcis.md).
  await page.keyboard.press('Enter');
  await page.keyboard.press('Control+b');
  await taper('gras');
  await page.keyboard.press('Control+b');
  await taper(' ');
  // Ctrl+Maj+H ne surligne plus rien.
  await page.keyboard.press('Control+Shift+h');
  await taper('normal');
  await page.keyboard.press('Control+Shift+h');
  await taper(' ');
  await page.keyboard.press('Control+u');
  await taper('souligné');
  await page.keyboard.press('Control+u');
  await page.keyboard.press('Enter');
  await taper('### Titre trois');
  await attendreEnregistrement(page);
  expect(await lireCorps(vault, 'Projets')).toMatch(/\n\nfin\n\n\*\*gras\*\* normal <u>souligné<\/u>\n\n### Titre trois\n$/);

  // Comme en Markdown : `- [ ] ` fait une tâche, y compris au milieu d'une liste à puces.
  await entree();
  await taper('- [x] faite');
  await entree();
  await taper('autre');
  await entree(2);
  await taper('- puce');
  await entree();
  await taper('[ ] devenue tâche');
  await attendreEnregistrement(page);
  expect(await lireCorps(vault, 'Projets')).toMatch(/\n\n### Titre trois\n\n- \[x\] faite\n- \[ \] autre\n\n\* puce\n\n- \[ \] devenue tâche\n$/);

  // Annuler retire la dernière frappe du fichier aussi.
  await taper(' zzz');
  await attendreEnregistrement(page);
  expect(await lireCorps(vault, 'Projets')).toContain('zzz');
  await page.keyboard.press('Control+z');
  await attendreEnregistrement(page);
  expect(await lireCorps(vault, 'Projets')).not.toContain('zzz');
  await fermer(session);
});

test('cocher une tâche ne change que sa ligne', async () => {
  const session = await lancer(await preparer());
  const { page, vault } = session;
  await ouvrirPage(page, 'Courses');
  await editeur(page).locator('li', { hasText: 'Tomates' }).locator('input[type="checkbox"]').click();
  await attendreEnregistrement(page);
  expect(await lireCorps(vault, 'Courses')).toBe('- [ ] Pâtes\n- [x] Tomates\n- [x] Café\n');
  await fermer(session);
});

test('la case d’une tâche est centrée sur la première ligne de son texte', async () => {
  const session = await lancer(await preparer());
  const { page } = session;
  await ouvrirPage(page, 'Courses');
  const { centreDeLaCase, centreDuTexte } = await editeur(page).evaluate((racine) => {
    const item = racine.querySelector('ul[data-type="taskList"] > li');
    const caseACocher = item?.querySelector('input')?.getBoundingClientRect();
    const plage = racine.ownerDocument.createRange();
    const texte = item?.querySelector('p');
    if (texte) {
      plage.selectNodeContents(texte);
    }
    const ligne = plage.getClientRects()[0];
    return { centreDeLaCase: (caseACocher?.top ?? 0) + (caseACocher?.height ?? 0) / 2, centreDuTexte: (ligne?.top ?? 0) + (ligne?.height ?? 0) / 2 };
  });
  expect(Math.abs(centreDeLaCase - centreDuTexte)).toBeLessThan(1.5);
  await fermer(session);
});

test('changer de page ou fermer la fenêtre enregistre la frappe en attente', async () => {
  const session = await lancer(await preparer());
  const { page, vault } = session;

  await ouvrirPage(page, 'Courses');
  await editeur(page).locator('li', { hasText: 'Café' }).locator('p').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' moulu');
  // Sans attendre l'enregistrement automatique.
  await ligne(page, 'Bienvenue').click();
  await expect.poll(() => lireCorps(vault, 'Courses')).toBe('- [ ] Pâtes\n- [ ] Tomates\n- [x] Café moulu\n');

  await ouvrirPage(page, 'Courses');
  await editeur(page).locator('li', { hasText: 'Pâtes' }).locator('p').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' complètes');
  await fermer(session);
  expect(await lireCorps(vault, 'Courses')).toBe('- [ ] Pâtes complètes\n- [ ] Tomates\n- [x] Café moulu\n');
});

test('une page modifiée par un autre outil est rechargée, et jamais écrasée pendant la frappe', async () => {
  const session = await lancer(await preparer());
  const { page, vault } = session;
  const fichier = join(vault, 'Courses', 'page.md');
  await ouvrirPage(page, 'Courses');

  // Sans frappe en cours : la page affiche la nouvelle version.
  const texte = await readFile(fichier, 'utf8');
  await writeFile(fichier, texte + '- [ ] Ajouté ailleurs\n');
  await expect(editeur(page).locator('li', { hasText: 'Ajouté ailleurs' })).toBeVisible();

  // Pendant la frappe : la version de l'autre outil est gardée à côté, la mienne est enregistrée.
  await editeur(page).locator('li', { hasText: 'Pâtes' }).locator('p').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' fraîches');
  const ailleurs = (await readFile(fichier, 'utf8')) + '- [ ] Conflit\n';
  await writeFile(fichier, ailleurs);
  await expect(page.getByRole('alert')).toContainText('modifiée ailleurs');
  expect(await lireCorps(vault, 'Courses')).toContain('Pâtes fraîches');
  const fichiers = await lireVault(vault);
  const conflit = Object.keys(fichiers).find((chemin) => chemin.startsWith('Courses/page.conflit-'));
  expect(conflit).toBeDefined();
  expect(fichiers[conflit ?? '']).toBe(ailleurs);
  await fermer(session);
});

test('après un rechargement depuis le disque, Ctrl+Z n’annule pas la modification reçue', async () => {
  const session = await lancer(await preparer());
  const { page, vault } = session;
  const fichier = join(vault, 'Courses', 'page.md');
  await ouvrirPage(page, 'Courses');

  // Une frappe d'avant le rechargement : son annulation ne doit pas non plus défaire la version reçue.
  await editeur(page).locator('li', { hasText: 'Pâtes' }).locator('p').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' fraîches');
  await expect.poll(() => lireCorps(vault, 'Courses')).toContain('Pâtes fraîches');
  await attendreEnregistrement(page);

  const recu = (await readFile(fichier, 'utf8')) + '- [ ] Ajouté ailleurs\n';
  await writeFile(fichier, recu);
  await expect(editeur(page).locator('li', { hasText: 'Ajouté ailleurs' })).toBeVisible();

  await editeur(page).locator('li', { hasText: 'Tomates' }).locator('p').click();
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  // Le temps qu'un enregistrement parte, s'il devait y en avoir un.
  await page.waitForTimeout(1500);
  await attendreEnregistrement(page);
  await expect(editeur(page).locator('li', { hasText: 'Ajouté ailleurs' })).toBeVisible();
  expect(await readFile(fichier, 'utf8')).toBe(recu);
  await fermer(session);
});

test('une note venue d’un autre outil est montrée en lecture seule, sans être modifiée', async () => {
  const session = await lancer(await preparer());
  const { page, vault } = session;
  const avant = await lireVault(vault);
  await ligne(page, 'Note externe (non importé)').click();
  await expect(page.getByRole('button', { name: 'Importer dans Notes' })).toBeVisible();
  const apercu = page.locator('.notes-page');
  await expect(apercu.locator('h1')).toHaveText('Note externe');
  await expect(apercu).toHaveAttribute('contenteditable', 'false');
  await fermer(session);
  expect(await lireVault(vault)).toEqual(avant);
});

test('un surlignage déjà écrit dans un fichier est affiché et reste intact', async () => {
  const prepare = await preparerCoursesClassique();
  const fichier = join(prepare.vault, 'Courses', 'page.md');
  const avant = await readFile(fichier, 'utf8');
  await writeFile(fichier, avant.replace('- [ ] Pâtes', '- [ ] Pâtes ==fraîches==') + '\nUn ==mot surligné== ailleurs.\n');
  const session = await lancer(prepare);
  const { page } = session;
  await ouvrirPage(page, 'Courses');
  await expect(editeur(page).locator('mark')).toHaveText(['fraîches', 'mot surligné']);
  // Une modification dans le même bloc récrit la marque telle qu'elle était.
  await editeur(page).locator('p', { hasText: 'ailleurs' }).click();
  await page.keyboard.press('End');
  await page.keyboard.type(' Ajout.', { delay: 15 });
  await attendreEnregistrement(page);
  const corps = await lireCorps(prepare.vault, 'Courses');
  expect(corps).toContain('- [ ] Pâtes ==fraîches==\n');
  expect(corps).toContain('Un ==mot surligné== ailleurs. Ajout.\n');
  await fermer(session);
});

test('parenthèses, crochets et guillemets se ferment seuls, curseur au milieu', async () => {
  const session = await lancer(await preparer());
  const { page, vault } = session;
  await ouvrirPage(page, 'Bienvenue');
  await editeur(page).locator('p', { hasText: 'Cette page rassemble' }).click();
  await page.keyboard.press('End');
  // « ( » pose « (  ) » et « « » pose « «  » » (espaces insécables), curseur au milieu.
  await page.keyboard.type(' (voir «notes', { delay: 15 });
  await page.keyboard.press('End');
  await page.keyboard.type(' et [', { delay: 15 });
  await page.keyboard.press('Backspace');
  await page.keyboard.type(' fin) l’arbre.', { delay: 15 });
  await attendreEnregistrement(page);
  expect(await lireCorps(vault, 'Bienvenue')).toContain("tests d'aller-retour. ( voir «\u00a0notes\u00a0» ) et  fin) l’arbre.\n");
  await fermer(session);
});

test('une page montre ses sous-pages en blocs sous son titre, sans rien écrire dans son fichier', async () => {
  const session = await lancer(await preparer());
  const { page, vault } = session;
  const avant = await readFile(join(vault, 'Projets', 'page.md'), 'utf8');
  await ouvrirPage(page, 'Projets');
  const bloc = page.getByRole('navigation', { name: 'Sous-pages' });
  await expect(bloc.getByRole('button')).toHaveText(['Site perso', 'Refonte du NAS', '+Nouvelle sous-page']);
  await bloc.getByRole('button', { name: 'Refonte du NAS' }).click();
  await expect(titreDePage(page)).toHaveText('Refonte du NAS');
  // Une page sans sous-page n'a pas de bloc.
  await expect(page.getByRole('navigation', { name: 'Sous-pages' })).toHaveCount(0);
  expect(await readFile(join(vault, 'Projets', 'page.md'), 'utf8')).toBe(avant);
  await fermer(session);
});

test('cocher une tâche coche ses sous-tâches à tous les niveaux, décocher ne décoche qu’elle', async () => {
  const prepare = await preparerCoursesClassique();
  const fichier = join(prepare.vault, 'Courses', 'page.md');
  const avant = await readFile(fichier, 'utf8');
  await writeFile(fichier, avant.replace('- [ ] Pâtes', '- [ ] React\n  - [ ] HTML\n    - [ ] head\n- [ ] Pâtes'));
  const session = await lancer(prepare);
  const { page } = session;
  await ouvrirPage(page, 'Courses');
  await editeur(page).locator('li', { hasText: 'React' }).first().locator('input[type=checkbox]').first().check();
  await attendreEnregistrement(page);
  expect(await lireCorps(prepare.vault, 'Courses')).toContain('- [x] React\n  - [x] HTML\n    - [x] head\n');
  await editeur(page).locator('li', { hasText: 'React' }).first().locator('input[type=checkbox]').first().uncheck();
  await attendreEnregistrement(page);
  expect(await lireCorps(prepare.vault, 'Courses')).toContain('- [ ] React\n  - [x] HTML\n    - [x] head\n');
  await fermer(session);
});

test('un fichier Markdown déposé devient une sous-page, images comprises, ou s’ajoute à la page ouverte', async () => {
  const preparation = await preparer();
  // Un export d'un autre outil : titre en première ligne, une image à côté, une autre hors de son dossier (ignorée).
  const dehors = await mkdtemp(join(tmpdir(), 'notes-depot-'));
  await mkdir(join(dehors, 'export', 'images'), { recursive: true });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await writeFile(join(dehors, 'export', 'images', 'schema.png'), png);
  await writeFile(join(dehors, 'secret.png'), png);
  const fichier = join(dehors, 'export', 'Cours du lundi.md');
  await writeFile(fichier, '# Cours du lundi\n\nTexte du cours.\n\n![Schéma](images/schema.png)\n\n![Hors](../secret.png)\n');
  const session = await lancer(preparation);
  const { page, vault } = session;
  await ouvrirPage(page, 'Bienvenue');

  // Le main ne lit que les fichiers désignés par l'utilisateur : ceux-ci le sont comme par un dépôt ou le sélecteur.
  await page.evaluate("document.body.appendChild(Object.assign(document.createElement('input'), { type: 'file', multiple: true, id: 'essai-depot' }))");
  await page.locator('#essai-depot').setInputFiles([fichier, join(dehors, 'secret.png')]);
  await page.evaluate("const champ = document.getElementById('essai-depot'); [...champ.files].forEach((f) => window.notes.cheminDuFichier(f)); champ.remove()");

  type Depot = { ok: boolean; pages?: { chemin: string }[]; markdown?: string };
  const creer = await page.evaluate((chemin) => (globalThis as unknown as { notes: { creerPagesDepuisMarkdown: (d: unknown) => Promise<Depot> } }).notes.creerPagesDepuisMarkdown({ fichiers: [chemin], parent: 'Bienvenue' }), fichier);
  expect(creer.ok).toBe(true);
  expect(creer.pages?.[0]?.chemin).toBe('Bienvenue/Cours du lundi');
  const corps = await lireCorps(vault, 'Bienvenue/Cours du lundi');
  expect(corps).toBe('Texte du cours.\n\n![Schéma](assets/schema.png)\n\n![Hors](../secret.png)\n');
  expect(await readFile(join(vault, 'Bienvenue', 'Cours du lundi', 'assets', 'schema.png'))).toEqual(png);

  // Ajouter à la page ouverte : le texte revient avec ses images copiées dans le dossier de la page.
  const ajout = await page.evaluate((chemin) => (globalThis as unknown as { notes: { markdownAAjouter: (d: unknown) => Promise<Depot> } }).notes.markdownAAjouter({ fichiers: [chemin], page: 'Bienvenue' }), fichier);
  // « Bienvenue » a déjà un schema.png : la copie prend un autre nom, rien n'est écrasé.
  expect(ajout.markdown).toBe('# Cours du lundi\n\nTexte du cours.\n\n![Schéma](assets/schema-2.png)\n\n![Hors](../secret.png)\n');
  expect(await readFile(join(vault, 'Bienvenue', 'assets', 'schema-2.png'))).toEqual(png);
  // Un fichier qui n'est pas du Markdown est refusé.
  const refus = await page.evaluate((chemin) => (globalThis as unknown as { notes: { markdownAAjouter: (d: unknown) => Promise<Depot> } }).notes.markdownAAjouter({ fichiers: [chemin], page: 'Bienvenue' }), join(dehors, 'secret.png'));
  expect(refus.ok).toBe(false);
  await fermer(session);
});

test('en écrivant en fin de page, la ligne en cours reste au-dessus du dernier tiers de la fenêtre', async () => {
  const session = await lancer(await preparer());
  const { page } = session;
  await ouvrirPage(page, 'Bienvenue');
  await editeur(page).click();
  await page.keyboard.press('Control+End');
  for (let ligne = 0; ligne < 40; ligne++) {
    await page.keyboard.press('Enter');
    await page.keyboard.type(`Ligne ${ligne}`);
  }
  const { bas, hauteur } = await page.evaluate(() => {
    const fenetre = globalThis as unknown as { innerHeight: number; getSelection(): { getRangeAt(index: number): { getBoundingClientRect(): { bottom: number } } } };
    return { bas: fenetre.getSelection().getRangeAt(0).getBoundingClientRect().bottom, hauteur: fenetre.innerHeight };
  });
  expect(bas).toBeLessThan((hauteur * 2) / 3 + 40);
  await fermer(session);
});

test('Ctrl+F cherche dans la page sans accents ni casse, Entrée passe au suivant, Échap sélectionne le passage', async () => {
  const session = await lancer(await preparer());
  const { page, vault } = session;
  await ouvrirPage(page, 'Projets');
  await editeur(page).click();
  await page.keyboard.type('Été, puis ete et enfin ETE.', { delay: 10 });
  await page.keyboard.press('Control+f');
  const recherche = page.getByRole('search', { name: 'Rechercher dans la page' });
  await recherche.getByRole('textbox').fill('ete');
  await expect(recherche.getByRole('status')).toHaveText('1 sur 3');
  await expect(editeur(page).locator('.recherche-trouve, .recherche-courant')).toHaveCount(3);
  await page.keyboard.press('Enter');
  await expect(recherche.getByRole('status')).toHaveText('2 sur 3');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.press('Shift+Enter');
  await expect(recherche.getByRole('status')).toHaveText('3 sur 3');
  // Échap : la barre se ferme, le passage en cours est sélectionné dans la page, la frappe le remplace.
  await page.keyboard.press('Escape');
  await expect(recherche).toBeHidden();
  await expect(editeur(page).locator('.recherche-trouve, .recherche-courant')).toHaveCount(0);
  await page.keyboard.type('été');
  await attendreEnregistrement(page);
  expect(await lireCorps(vault, 'Projets')).toBe('Été, puis ete et enfin été.\n');
  await fermer(session);
});

test('Maj+Entrée ne coupe pas la ligne d\'un titre', async () => {
  const session = await lancer(await preparer());
  const { page } = session;
  await ouvrirPage(page, 'Bienvenue');
  const contenu = editeur(page);
  await contenu.locator('h1').click();
  await page.keyboard.press('End');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('suite');
  await expect(contenu.locator('h1 br')).toHaveCount(0);
  await expect(contenu.locator('h1')).toHaveText('Bienvenue dans Notessuite');
  await fermer(session);
});
