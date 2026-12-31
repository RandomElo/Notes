package fr.eloi.notes.secrets

import android.app.Activity
import android.content.Intent
import android.net.Uri
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import fr.eloi.notes.smb.IdentitesDuNas
import org.json.JSONObject
import java.util.concurrent.Executors

/**
 * Ce que la WebView peut savoir du mot de passe : s'il est enregistré. Elle peut l'effacer, jamais le lire.
 * La sauvegarde des réglages se fait ici pour cette raison : le mot de passe passe du coffre au
 * fichier chiffré sans traverser le pont.
 */
@CapacitorPlugin(name = "Secrets")
class SecretsPlugin : Plugin() {
    private val coffre by lazy { SecretStore(context) }

    private val fil = Executors.newSingleThreadExecutor { Thread(it, "notes-sauvegarde").apply { isDaemon = true } }

    /** La phrase reste ici pendant le sélecteur : retirée de l'appel, qu'Android pourrait sinon mettre de côté. */
    private var phraseEnAttente: CharArray? = null

    @PluginMethod
    fun sauvegarder(call: PluginCall) {
        if (!garderPhrase(call)) return
        val intention = Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/octet-stream")
            .putExtra(Intent.EXTRA_TITLE, "notes-reglages.sauvegarde")
        startActivityForResult(call, intention, "fichierACreer")
    }

    @PluginMethod
    fun restaurer(call: PluginCall) {
        if (!garderPhrase(call)) return
        val intention = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
        startActivityForResult(call, intention, "fichierARelire")
    }

    @ActivityCallback
    private fun fichierACreer(call: PluginCall?, resultat: ActivityResult) = avecFichier(call, resultat) { appel, adresse, phrase ->
        val contenu = JSONObject()
        for (nom in CHAMPS) contenu.put(nom, appel.getString(nom) ?: "")
        val motDePasse = coffre.lire(destinataire(contenu)) ?: return@avecFichier appel.reject("Le mot de passe du NAS est à ressaisir avant de sauvegarder.")
        try {
            contenu.put("motDePasse", String(motDePasse))
        } finally {
            motDePasse.fill('\u0000')
        }
        val clair = contenu.toString().toByteArray()
        try {
            val chiffre = Sauvegarde.chiffrer(clair, phrase)
            // « wt » : un fichier existant est remplacé en entier.
            context.contentResolver.openOutputStream(adresse, "wt")!!.use { it.write(chiffre) }
        } finally {
            clair.fill(0)
        }
        appel.resolve(JSObject().put("fait", true))
    }

    @ActivityCallback
    private fun fichierARelire(call: PluginCall?, resultat: ActivityResult) = avecFichier(call, resultat) { appel, adresse, phrase ->
        val fichier = context.contentResolver.openInputStream(adresse)!!.use { flux ->
            val tampon = ByteArray(TAILLE_MAXIMALE)
            var lus = 0
            while (lus < tampon.size) {
                val n = flux.read(tampon, lus, tampon.size - lus)
                if (n < 0) break
                lus += n
            }
            tampon.copyOf(lus)
        }
        val contenu = try {
            val clair = Sauvegarde.dechiffrer(fichier, phrase)
            try {
                JSONObject(String(clair))
            } finally {
                clair.fill(0)
            }
        } catch (_: Exception) {
            return@avecFichier appel.reject("Phrase de passe fausse, ou ce n’est pas une sauvegarde de Notes.")
        }
        val motDePasse = contenu.getString("motDePasse").toCharArray()
        try {
            coffre.enregistrer(motDePasse, destinataire(contenu))
        } finally {
            motDePasse.fill('\u0000')
        }
        val reglages = JSObject()
        for (nom in CHAMPS) reglages.put(nom, contenu.optString(nom))
        appel.resolve(JSObject().put("fait", true).put("reglages", reglages))
    }

    private fun garderPhrase(call: PluginCall): Boolean {
        val phrase = call.getString("phrase")
        call.data.remove("phrase")
        if (phrase.isNullOrEmpty()) {
            call.reject("Phrase de passe manquante.")
            return false
        }
        phraseEnAttente = phrase.toCharArray()
        return true
    }

    /** Suite du sélecteur de fichier, hors du thread de l'interface : la dérivation de la clé prend du temps. */
    private fun avecFichier(call: PluginCall?, resultat: ActivityResult, travail: (PluginCall, Uri, CharArray) -> Unit) {
        val phrase = phraseEnAttente
        phraseEnAttente = null
        if (call == null) return
        val adresse = resultat.data?.data
        if (resultat.resultCode != Activity.RESULT_OK || adresse == null) {
            phrase?.fill('\u0000')
            call.resolve(JSObject().put("fait", false))
            return
        }
        if (phrase == null) {
            call.reject("Android a relancé l’application : recommence.")
            return
        }
        fil.execute {
            try {
                travail(call, adresse, phrase)
            } catch (_: Exception) {
                call.reject("Impossible de lire ou d’écrire ce fichier.")
            } finally {
                phrase.fill('\u0000')
            }
        }
    }

    /** Les mêmes adresses et le même compte qu'à la connexion (SmbPlugin.connecter). */
    private fun destinataire(contenu: JSONObject): String {
        val hotes = listOf("hote", "hoteTailscale").map { contenu.optString(it).trim() }.filter { it.isNotEmpty() }.distinct()
        return SecretStore.destinataire(hotes, contenu.optString("utilisateur"))
    }

    private companion object {
        val CHAMPS = listOf("hote", "hoteTailscale", "partage", "dossierVault", "utilisateur")
        const val TAILLE_MAXIMALE = 64 * 1024
    }

    @PluginMethod
    fun presence(call: PluginCall) {
        call.resolve(JSObject().put("present", coffre.present()))
    }

    @PluginMethod
    fun effacer(call: PluginCall) {
        coffre.effacer()
        IdentitesDuNas(context).oublier()
        call.resolve()
    }
}
