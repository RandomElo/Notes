import { lazy } from 'react';

/** Écrans et fenêtres ouverts rarement : leur code n'est chargé qu'à la première ouverture. */
export const AiUsageScreen = lazy(() => import('./features/ai/AiUsageScreen').then((module) => ({ default: module.AiUsageScreen })));
export const ConflictDialog = lazy(() => import('./features/conflicts/ConflictDialog').then((module) => ({ default: module.ConflictDialog })));
export const ExportDialog = lazy(() => import('./features/export/ExportDialog').then((module) => ({ default: module.ExportDialog })));
export const MarkdownDropDialog = lazy(() => import('./features/markdown-drop/MarkdownDropDialog').then((module) => ({ default: module.MarkdownDropDialog })));
export const NotionImportPanel = lazy(() => import('./features/notion-import/NotionImportPanel').then((module) => ({ default: module.NotionImportPanel })));
export const ThemePanel = lazy(() => import('./features/theme/ThemePanel').then((module) => ({ default: module.ThemePanel })));
export const TrashScreen = lazy(() => import('./features/trash/TrashScreen').then((module) => ({ default: module.TrashScreen })));
