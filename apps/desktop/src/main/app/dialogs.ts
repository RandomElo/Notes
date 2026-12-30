import { extensionsDImage } from '@notes/core';
import { app, dialog } from 'electron';
import { dirname, join } from 'node:path';
import { fenetrePrincipale } from './window';

/** Sélecteur de dossier du système pour le vault. null si l'utilisateur annule. */
export async function choisirDossierVault(dossierPropose: string): Promise<string | null> {
  const fenetre = fenetrePrincipale();
  if (fenetre === null) {
    return null;
  }
  const choix = await dialog.showOpenDialog(fenetre, {
    title: 'Dossier des notes',
    defaultPath: dossierPropose,
    buttonLabel: 'Choisir ce dossier',
    properties: ['openDirectory', 'createDirectory'],
  });
  return choix.canceled ? null : (choix.filePaths[0] ?? null);
}

/** Sélecteur de fichiers du système pour insérer des images. Liste vide si l'utilisateur annule. */
export async function choisirImages(): Promise<string[]> {
  const fenetre = fenetrePrincipale();
  if (fenetre === null) {
    return [];
  }
  const choix = await dialog.showOpenDialog(fenetre, {
    title: 'Insérer une image',
    buttonLabel: 'Insérer',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Images', extensions: extensionsDImage }],
  });
  return choix.canceled ? [] : choix.filePaths;
}

/** Sélecteur de fichiers du système pour les archives d'un export Notion. Liste vide si l'utilisateur annule. */
export async function choisirArchivesNotion(): Promise<string[]> {
  const fenetre = fenetrePrincipale();
  if (fenetre === null) {
    return [];
  }
  const choix = await dialog.showOpenDialog(fenetre, {
    title: 'Export de Notion',
    defaultPath: app.getPath('downloads'),
    buttonLabel: 'Importer',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Export Notion (.zip)', extensions: ['zip'] }],
  });
  return choix.canceled ? [] : choix.filePaths;
}

/** Dossier du dernier export, proposé au suivant. Au premier, le dossier Documents. */
let dossierDExport: string | null = null;

/** Boîte « Enregistrer sous » du système pour un export. null si l'utilisateur annule. */
export async function choisirDestinationDExport(nomPropose: string, format: { extension: string; libelle: string }): Promise<string | null> {
  const fenetre = fenetrePrincipale();
  if (fenetre === null) {
    return null;
  }
  const choix = await dialog.showSaveDialog(fenetre, {
    title: 'Exporter',
    defaultPath: join(dossierDExport ?? app.getPath('documents'), nomPropose),
    buttonLabel: 'Exporter',
    filters: [{ name: format.libelle, extensions: [format.extension] }],
    properties: ['showOverwriteConfirmation', 'createDirectory'],
  });
  if (choix.canceled || choix.filePath === undefined || choix.filePath === '') {
    return null;
  }
  dossierDExport = dirname(choix.filePath);
  return choix.filePath;
}
