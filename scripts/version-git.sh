#!/usr/bin/env bash
# Version automatique depuis git. Usage : eval "$(bash scripts/version-git.sh)"
# NOTES_VERSION = <majeur.mineur du package.json>.<nombre de commits>
#   (+42 : commits regroupés avant le push du 2026-12-30, jamais de version en arrière)
# NOTES_VERSION_CODE = minutes écoulées depuis 2026-01-01 UTC (croissant, pour Android)
set -euo pipefail
racine="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
base="$(node -p "require('$racine/package.json').version.split('.').slice(0,2).join('.')")"
# La sortie est évaluée par l'appelant : la version doit n'être que des chiffres.
[[ "$base" =~ ^[0-9]+\.[0-9]+$ ]] || { echo "version invalide dans package.json" >&2; exit 1; }
printf 'export NOTES_VERSION=%q\n' "$base.$(( $(git -C "$racine" rev-list --count HEAD) + 42 ))"
printf 'export NOTES_VERSION_CODE=%q\n' "$(( ($(date -u +%s) - 1767225600) / 60 ))"
