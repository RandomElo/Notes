#!/usr/bin/env bash
# Construit l'APK de Notes pour Android : application web, synchronisation Capacitor, Gradle.
# Usage : npm run android:apk (APK dans apps/mobile/release/), npm run android:installer (et l'installe par adb).
# Il faut Java 21 (paquet openjdk-21-jdk-headless) et le SDK Android (ANDROID_HOME, /opt/android-sdk par défaut).
set -euo pipefail

racine="$(cd "$(dirname "$0")/.." && pwd)"
eval "$(bash "$racine/scripts/version-git.sh")"
mobile="$racine/apps/mobile"
export ANDROID_HOME="${ANDROID_HOME:-/opt/android-sdk}"
if [[ -z "${JAVA_HOME:-}" || ! -x "$JAVA_HOME/bin/javac" ]] || ! "$JAVA_HOME/bin/javac" -version 2>&1 | grep -q ' 21'; then
  JAVA_HOME="$(ls -d /usr/lib/jvm/java-21-openjdk-* 2>/dev/null | head -1 || true)"
  if [[ -z "$JAVA_HOME" ]]; then
    echo "Java 21 introuvable : sudo apt install openjdk-21-jdk-headless" >&2
    exit 1
  fi
  export JAVA_HOME
fi
[[ -f "$mobile/android/local.properties" ]] || echo "sdk.dir=$ANDROID_HOME" > "$mobile/android/local.properties"

# Signature : variables NOTES_ANDROID_* de l'environnement, sinon du fichier .env (lu ligne à ligne, jamais exécuté).
if [[ -f "$racine/.env" ]]; then
  while IFS='=' read -r nom valeur; do
    [[ -n "${!nom:-}" ]] || export "$nom=${valeur%$'\r'}"
  done < <(grep -E '^NOTES_ANDROID_[A-Z_]+=' "$racine/.env" || true)
fi
if [[ -z "${NOTES_ANDROID_CLE:-}" || ! -f "$NOTES_ANDROID_CLE" || -z "${NOTES_ANDROID_CLE_MOT_DE_PASSE:-}" ]]; then
  echo "Clé de signature Android absente. La créer une fois, hors du dépôt, puis la garder précieusement :" >&2
  echo "  keytool -genkeypair -keystore ~/.config/notes/android.p12 -alias notes -keyalg RSA -keysize 4096 -validity 10000" >&2
  echo "puis renseigner NOTES_ANDROID_CLE et NOTES_ANDROID_CLE_MOT_DE_PASSE dans .env (voir .env.example)." >&2
  exit 1
fi

version="$NOTES_VERSION"
(cd "$mobile" && npx vite build && npx cap sync android)
(cd "$mobile/android" && ./gradlew --quiet assembleRelease)
mkdir -p "$mobile/release"
apk="$mobile/release/Notes-$version.apk"
cp "$mobile/android/app/build/outputs/apk/release/app-release.apk" "$apk"
echo "APK : $apk"

if [[ "${1:-}" == "installer" ]]; then
  adb="$ANDROID_HOME/platform-tools/adb"
  if [[ "$("$adb" devices | grep -c 'device$')" -ne 1 ]]; then
    echo "Branche le téléphone en USB, débogage USB activé (ou un seul émulateur lancé), puis relance." >&2
    exit 1
  fi
  "$adb" install -r "$apk"
  echo "Notes $version installée sur le téléphone."
fi
