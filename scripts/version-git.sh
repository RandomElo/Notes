#!/usr/bin/env bash
# Version automatique depuis git. Usage : eval "$(bash scripts/version-git.sh)"
# NOTES_VERSION = <majeur.mineur du package.json>.<nombre de commits>
# NOTES_VERSION_CODE = minutes écoulées depuis 2026-01-01 UTC (croissant, pour Android)
set -euo pipefail
racine="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
base="$(node -p "require('$racine/package.json').version.split('.').slice(0,2).join('.')")"
echo "export NOTES_VERSION=$base.$(git -C "$racine" rev-list --count HEAD)"
echo "export NOTES_VERSION_CODE=$(( ($(date -u +%s) - 1767225600) / 60 ))"
